const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { parseEnv, EnvValidationError } = require('../config/env');

const EXAMPLE = dotenv.parse(fs.readFileSync(path.join(__dirname, '..', '.env.example')));

const STRONG_ACCESS_SECRET = 'a'.repeat(32);
const STRONG_REFRESH_SECRET = 'b'.repeat(32);

const validEnv = (overrides = {}) => ({
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://localhost:27017/loanvault',
  JWT_SECRET: 'dev-access-secret',
  JWT_REFRESH_SECRET: 'dev-refresh-secret',
  CLIENT_URL: 'http://localhost:5173',
  ...overrides,
});

const productionEnv = (overrides = {}) =>
  validEnv({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/loanvault',
    JWT_SECRET: STRONG_ACCESS_SECRET,
    JWT_REFRESH_SECRET: STRONG_REFRESH_SECRET,
    CLIENT_URL: 'https://app.example.com',
    ...overrides,
  });

const issuesOf = (source) => {
  try {
    parseEnv(source);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvValidationError);
    return error.issues;
  }
  throw new Error('Expected the environment to be rejected');
};

describe('environment validation', () => {
  it('accepts a complete development environment and fills in defaults', () => {
    expect(parseEnv(validEnv())).toMatchObject({ NODE_ENV: 'development', PORT: '5000' });
  });

  it('accepts the values in .env.example for local development', () => {
    expect(() => parseEnv(EXAMPLE)).not.toThrow();
  });

  it('lists every missing variable by name', () => {
    expect(issuesOf({})).toEqual([
      { name: 'NODE_ENV', problem: 'is required' },
      { name: 'MONGODB_URI', problem: 'is required' },
      { name: 'JWT_SECRET', problem: 'is required' },
      { name: 'JWT_REFRESH_SECRET', problem: 'is required' },
      { name: 'CLIENT_URL', problem: 'is required' },
    ]);
  });

  it('treats an empty or blank value as missing', () => {
    expect(issuesOf(validEnv({ JWT_SECRET: '   ', CLIENT_URL: '' }))).toEqual([
      { name: 'JWT_SECRET', problem: 'is required' },
      { name: 'CLIENT_URL', problem: 'is required' },
    ]);
  });

  it('rejects invalid values', () => {
    const names = issuesOf(
      validEnv({ NODE_ENV: 'staging', MONGODB_URI: 'postgres://db', EMAIL_TRANSPORT: 'pigeon', LOG_LEVEL: 'loud' })
    ).map(({ name }) => name);

    expect(names).toEqual(['NODE_ENV', 'MONGODB_URI', 'EMAIL_TRANSPORT', 'LOG_LEVEL']);
  });

  it('never includes a value in the error', () => {
    const secret = 'Super-Secret-Value-123'; // Too short for production.
    const source = productionEnv({
      JWT_SECRET: secret,
      MONGODB_URI: `postgres://admin:${secret}@db`,
      LOG_LEVEL: secret,
      EMAIL_TRANSPORT: secret,
    });

    let message = '';
    try {
      parseEnv(source);
    } catch (error) {
      message = `${error.message} ${JSON.stringify(error.issues)}`;
    }

    expect(message).toContain('JWT_SECRET');
    expect(message).not.toContain(secret);
  });

  describe('in production', () => {
    it('accepts strong, different secrets', () => {
      expect(() => parseEnv(productionEnv())).not.toThrow();
    });

    it('rejects a secret shorter than 32 characters', () => {
      expect(issuesOf(productionEnv({ JWT_SECRET: 'x'.repeat(31) }))).toEqual([
        { name: 'JWT_SECRET', problem: 'must be at least 32 characters in production' },
      ]);
    });

    it('rejects the placeholder secrets from .env.example', () => {
      const source = productionEnv({ JWT_SECRET: EXAMPLE.JWT_SECRET, JWT_REFRESH_SECRET: EXAMPLE.JWT_REFRESH_SECRET });

      expect(issuesOf(source)).toEqual([
        { name: 'JWT_SECRET', problem: 'must not be the .env.example placeholder in production' },
        { name: 'JWT_REFRESH_SECRET', problem: 'must not be the .env.example placeholder in production' },
      ]);
    });

    it('rejects the same secret for access and refresh tokens', () => {
      expect(issuesOf(productionEnv({ JWT_REFRESH_SECRET: STRONG_ACCESS_SECRET }))).toEqual([
        { name: 'JWT_REFRESH_SECRET', problem: 'must differ from JWT_SECRET in production' },
      ]);
    });

    it('rejects the console email transport, which would log password reset links', () => {
      expect(issuesOf(productionEnv({ EMAIL_TRANSPORT: 'console' }))).toEqual([
        { name: 'EMAIL_TRANSPORT', problem: 'must not be console in production' },
      ]);
    });

    it('reports every problem at once', () => {
      const names = issuesOf(
        productionEnv({ CLIENT_URL: undefined, JWT_SECRET: 'short', JWT_REFRESH_SECRET: 'short' })
      ).map(({ name }) => name);

      expect(names).toEqual(['CLIENT_URL', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'JWT_REFRESH_SECRET']);
    });
  });
});
