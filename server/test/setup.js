// Vitest runs this file before each test file, in that test file's own process. It sets
// the test environment, starts a MongoDB replica set, and clears the data between tests.

// Set these before anything loads the app, because config/env.js validates them on load.
Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-only-access-token-secret-0123456789',
  JWT_REFRESH_SECRET: 'test-only-refresh-token-secret-0123456789',
  JWT_EXPIRE: '15m',
  JWT_REFRESH_EXPIRE: '7d',
  CLIENT_URL: 'http://localhost:5173',
  EMAIL_TRANSPORT: 'smtp',
  EMAIL_FROM: 'noreply@example.com',
  EMAIL_FROM_NAME: 'LoanVault Tests',
  TWO_FA_APP_NAME: 'LoanVault Tests',
  LOG_LEVEL: 'silent',
  // The general limit would interrupt long tests. The stricter login and registration
  // limit stays on.
  RATE_LIMIT_MAX: '100000',
  // Nothing listens on port 1, so a test that loses its connection can never reach a real
  // database. The hooks below connect to the in-memory one.
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
});

const bcrypt = require('bcryptjs');
const { startDatabase, clearDatabase, stopDatabase } = require('./support/database');
const { captureEmails, clearOutbox } = require('./support/outbox');
const { resetRateLimits } = require('./support/rateLimits');

// The app hashes passwords with 12 rounds, which takes about 300 ms. Four rounds keep the
// tests fast.
const { genSalt } = bcrypt;
bcrypt.genSalt = () => genSalt(4);

// Tests never send real email.
captureEmails();

// The first run on a machine downloads MongoDB, about 600 MB, so allow plenty of time.
beforeAll(startDatabase, 10 * 60 * 1000);

afterEach(async () => {
  vi.useRealTimers();
  clearOutbox();
  await resetRateLimits();
  await clearDatabase();
});

afterAll(stopDatabase);
