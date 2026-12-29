const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

const SERVER_ENTRY = path.join(__dirname, '..', 'server.js');

const MIN_SECRET_LENGTH = 32;
const SECRET_NAMES = ['JWT_SECRET', 'JWT_REFRESH_SECRET'];

// The values shipped in .env.example. They are public, so production refuses them.
const PLACEHOLDER_SECRETS = [
  'your_super_secret_jwt_key_change_this_in_production_2024',
  'your_refresh_token_secret_change_this_in_production_2024',
];

// Every message is written here, so a message can never echo a rejected value.
const required = () => z.string({ error: 'is required' }).trim().min(1, { error: 'is required' });
const optionalEnum = (values) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.enum(values, { error: `must be one of: ${values.join(', ')}` }).optional()
  );

const envSchema = z.object({
  NODE_ENV: required().pipe(
    z.enum(['development', 'test', 'production'], { error: 'must be one of: development, test, production' })
  ),
  PORT: z.string().default('5000'),
  MONGODB_URI: required().pipe(
    z.string().regex(/^mongodb(\+srv)?:\/\//, { error: 'must start with mongodb:// or mongodb+srv://' })
  ),
  JWT_SECRET: required(),
  JWT_REFRESH_SECRET: required(),
  CLIENT_URL: required(),
  // Unset means console in development and smtp everywhere else.
  EMAIL_TRANSPORT: optionalEnum(['console', 'smtp']),
  LOG_LEVEL: optionalEnum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']),
});

class EnvValidationError extends Error {
  constructor(issues) {
    super(`Invalid environment configuration: ${issues.map((i) => `${i.name} ${i.problem}`).join('; ')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

const findProductionIssues = (source) => {
  const issues = [];

  SECRET_NAMES.forEach((name) => {
    const secret = source[name]?.trim();
    if (!secret) return; // Already reported as required.

    if (PLACEHOLDER_SECRETS.includes(secret)) {
      issues.push({ name, problem: 'must not be the .env.example placeholder in production' });
    } else if (secret.length < MIN_SECRET_LENGTH) {
      issues.push({ name, problem: `must be at least ${MIN_SECRET_LENGTH} characters in production` });
    }
  });

  const [access, refresh] = SECRET_NAMES.map((name) => source[name]?.trim());
  if (access && access === refresh) {
    issues.push({ name: 'JWT_REFRESH_SECRET', problem: 'must differ from JWT_SECRET in production' });
  }

  // The console transport writes live verification and password reset links to the logs.
  if (source.EMAIL_TRANSPORT === 'console') {
    issues.push({ name: 'EMAIL_TRANSPORT', problem: 'must not be console in production' });
  }

  return issues;
};

// Collects every problem before throwing, so one failed start reports all of them.
const parseEnv = (source) => {
  const result = envSchema.safeParse(source);
  const issues = result.success
    ? []
    : result.error.issues.map((issue) => ({ name: String(issue.path[0]), problem: issue.message }));

  if (source.NODE_ENV === 'production') {
    issues.push(...findProductionIssues(source));
  }

  if (issues.length > 0) {
    throw new EnvValidationError(issues);
  }

  return Object.freeze(result.data);
};

const loadEnv = () => {
  // Tests set every variable themselves. Skipping .env keeps a developer's real
  // database and SMTP settings out of a test run.
  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ path: path.join(__dirname, '..', '.env') });
  }

  try {
    return parseEnv(process.env);
  } catch (error) {
    // Only `node server.js` exits here. When something else imports the app, such as
    // the Vercel launcher or a test, throw so that the host reports the failure.
    const isDirectRun = require.main?.filename === SERVER_ENTRY;
    if (!(error instanceof EnvValidationError) || !isDirectRun) throw error;

    // The logger depends on this module, so write to stderr directly.
    const lines = error.issues.map(({ name, problem }) => `  ${name} ${problem}`);
    process.stderr.write(`[env] Invalid environment configuration:\n${lines.join('\n')}\n`);
    return process.exit(1);
  }
};

module.exports = { env: loadEnv(), parseEnv, EnvValidationError };
