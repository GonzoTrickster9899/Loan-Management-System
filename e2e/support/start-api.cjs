// Starts the API for the end-to-end tests: an in-memory MongoDB replica set, the demo
// accounts from the seed script, and `node server.js`. Playwright starts this before the
// tests and stops it afterwards, so no local MongoDB or Docker is needed.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const SERVER_DIR = path.join(__dirname, '..', '..', 'server');
const { startReplicaSet } = require(path.join(SERVER_DIR, 'test', 'support', 'replicaSet'));

// On Windows, Playwright force-stops this process, so the database cannot delete its own
// folder. Reusing one folder, emptied at each start, leaves at most one behind.
const DB_PATH = path.join(os.tmpdir(), 'loanvault-e2e-mongodb');

const main = async () => {
  fs.rmSync(DB_PATH, { recursive: true, force: true });
  fs.mkdirSync(DB_PATH, { recursive: true });
  const replicaSet = await startReplicaSet({ dbPath: DB_PATH });

  // NODE_ENV=test keeps server/.env out, so a developer's settings cannot change the run.
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    PORT: process.env.E2E_API_PORT,
    MONGODB_URI: replicaSet.getUri('loanvault_e2e'),
    CLIENT_URL: process.env.E2E_CLIENT_URL,
    JWT_SECRET: 'e2e-only-access-token-secret-0123456789',
    JWT_REFRESH_SECRET: 'e2e-only-refresh-token-secret-0123456789',
    EMAIL_TRANSPORT: 'console',
    LOG_LEVEL: 'warn',
  };

  execFileSync(process.execPath, ['seeds/seedAdmin.js'], { cwd: SERVER_DIR, env, stdio: 'inherit' });

  const api = spawn(process.execPath, ['server.js'], { cwd: SERVER_DIR, env, stdio: 'inherit' });

  const stop = async (code) => {
    api.kill();
    await replicaSet.stop();
    fs.rmSync(DB_PATH, { recursive: true, force: true });
    process.exit(code);
  };

  process.on('SIGINT', () => stop(0));
  process.on('SIGTERM', () => stop(0));
  api.on('exit', (code) => stop(code ?? 1));
};

main().catch((err) => {
  console.error('[e2e] Could not start the API:', err);
  process.exit(1);
});
