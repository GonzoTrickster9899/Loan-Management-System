const { fork, spawn } = require('child_process');
const net = require('net');
const path = require('path');

const SERVER_DIR = path.join(__dirname, '..', '..');
const SIGNAL_RELAY = path.join(__dirname, 'signalRelay.js');

// The process gets these instead of the test file's variables. Set every variable that
// a test depends on: the process loads server/.env, which can fill in anything left out.
const baseEnv = () => ({
  PATH: process.env.PATH,
  SystemRoot: process.env.SystemRoot, // Windows needs this to start Node.
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  CLIENT_URL: 'http://localhost:5173',
  EMAIL_TRANSPORT: 'smtp',
  LOG_LEVEL: 'silent',
  RATE_LIMIT_MAX: '100000',
});

// Runs `node <args>` in the server folder and resolves when it exits.
const runNode = (args, { env = {}, timeout = 20 * 1000 } = {}) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: SERVER_DIR, env: { ...baseEnv(), ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`node ${args.join(' ')} did not exit within ${timeout} ms.\n${stdout}\n${stderr}`));
    }, timeout);

    child.on('exit', (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    });
  });

const getFreePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

// Starts `node server.js`, the way `npm start` does, and waits until it serves requests.
const startServer = async (env = {}) => {
  const port = await getFreePort();
  const child = fork('server.js', [], {
    cwd: SERVER_DIR,
    env: { ...baseEnv(), ...env, PORT: String(port) },
    execArgv: ['--require', SIGNAL_RELAY],
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });

  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', (chunk) => (output.stdout += chunk));
  child.stderr.on('data', (chunk) => (output.stderr += chunk));
  const exited = new Promise((resolve) => child.on('exit', (code) => resolve(code)));

  const url = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 15 * 1000;
  while (Date.now() < deadline && child.exitCode === null) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }

  // Windows cannot deliver POSIX signals to another process, so there the server raises
  // the signal itself (see signalRelay.js). Elsewhere it gets a real signal.
  const sendSignal = (signal) => (process.platform === 'win32' ? child.send({ signal }) : child.kill(signal));

  return { url, child, output, exited, sendSignal };
};

module.exports = { runNode, startServer, getFreePort };
