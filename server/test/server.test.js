const { getDatabaseUri } = require('./support/database');
const { runNode, startServer } = require('./support/processes');

// These tests start Node processes, so they take longer than the others.
vi.setConfig({ testTimeout: 60 * 1000 });

const SECRET = 'Leaked-Secret-Value-42';

const PRODUCTION = {
  NODE_ENV: 'production',
  JWT_SECRET: 'production-access-secret-0123456789abcdef',
  JWT_REFRESH_SECRET: 'production-refresh-secret-0123456789abcdef',
};

describe('node server.js', () => {
  let server;

  afterEach(async () => {
    if (server?.child.exitCode === null) {
      server.child.kill();
      await server.exited;
    }
    server = null;
  });

  it.each(['SIGTERM', 'SIGINT'])(
    'serves the API, and on %s closes the server and the database cleanly',
    async (signal) => {
      server = await startServer({ MONGODB_URI: getDatabaseUri(), LOG_LEVEL: 'info' });

      await expect(fetch(`${server.url}/api/health`)).resolves.toHaveProperty('status', 200);
      // 401 means the request passed the database check and reached authentication.
      const login = await fetch(`${server.url}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'nobody@example.com', password: 'Wrong!1a' }),
      });
      expect(login.status).toBe(401);

      server.sendSignal(signal);

      await expect(server.exited).resolves.toBe(0);
      const messages = server.output.stdout
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line).msg);
      expect(messages).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^\[db\] Connected to /),
          expect.stringMatching(/^\[server\] Listening on port \d+ \(test\)$/),
          `[server] ${signal} received, shutting down`,
          '[server] Shutdown complete',
        ])
      );
    }
  );

  it('writes one JSON log line per request in production, without credentials or tokens', async () => {
    server = await startServer({ ...PRODUCTION, MONGODB_URI: getDatabaseUri(), LOG_LEVEL: 'info' });
    const post = (path, body, headers = {}) =>
      fetch(`${server.url}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body,
      });

    await post('/api/auth/login', JSON.stringify({ email: 'nobody@example.com', password: SECRET }), {
      Authorization: `Bearer ${SECRET}`,
      Cookie: `accessToken=${SECRET}; refreshToken=${SECRET}`,
    });
    await post('/api/auth/login', `{"password": "${SECRET}" oops`);
    await fetch(`${server.url}/api/auth/verify-email/${SECRET}`);
    await post(`/api/auth/refresh?refreshToken=${SECRET}`, '{}');

    server.sendSignal('SIGTERM');
    await server.exited;

    const lines = server.output.stdout.trim().split('\n');
    const entries = lines.map((line) => JSON.parse(line)); // Every line is JSON.
    const requests = entries.filter((entry) => entry.req);
    expect(requests.map(({ msg }) => msg.replace(/ \d+ms$/, ''))).toEqual([
      'GET /api/health 200',
      'POST /api/auth/login 401',
      'POST /api/auth/login 400',
      'GET /api/auth/verify-email/[Redacted] 400',
      'POST /api/auth/refresh?refreshToken=[Redacted] 401',
    ]);
    expect(server.output.stdout).not.toContain(SECRET);
    expect(server.output.stderr).not.toContain(SECRET);
  });

  it('exits with code 1 and names the problem when the configuration is invalid', async () => {
    const result = await runNode(['server.js'], {
      env: { ...PRODUCTION, JWT_SECRET: '', JWT_REFRESH_SECRET: SECRET },
    });

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('[env] Invalid environment configuration:');
    expect(result.stderr).toContain('JWT_SECRET is required');
    expect(result.stderr).toContain('JWT_REFRESH_SECRET must be at least 32 characters in production');
    expect(result.stderr).not.toContain(SECRET);
  });

  it('exits with code 1 when the database is unreachable at startup', async () => {
    const result = await runNode(['server.js'], { env: { LOG_LEVEL: 'info' } });

    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[server] Failed to start');
  });
});

describe('importing server.js, as Vercel does', () => {
  // Imports the app without running it, serves one request per path, and prints the results.
  const importAndRequest = (paths, env) =>
    runNode(
      [
        '-e',
        `
        const http = require('http');
        const mongoose = require('mongoose');
        const app = require('./server.js');
        const stateAfterImport = mongoose.connection.readyState;
        const listening = process._getActiveHandles().some((handle) => handle instanceof http.Server);
        const server = http.createServer(app).listen(0, async () => {
          const results = [];
          for (const path of ${JSON.stringify(paths)}) {
            const response = await fetch('http://127.0.0.1:' + server.address().port + path);
            results.push({ path, status: response.status, body: await response.json() });
          }
          console.log(JSON.stringify({ stateAfterImport, listening, results }));
          process.exit(0);
        });
        `,
      ],
      { env }
    );

  it('neither connects nor listens on import, and connects on the first API request', async () => {
    const result = await importAndRequest(['/api/health', '/api/auth/me'], {
      ...PRODUCTION,
      MONGODB_URI: getDatabaseUri(),
    });

    const output = JSON.parse(result.stdout);
    expect(output.stateAfterImport).toBe(0);
    expect(output.listening).toBe(false);
    expect(output.results.map(({ status }) => status)).toEqual([200, 401]);
  });

  it('returns 503 for API requests while the database is unreachable, and still answers the health check', async () => {
    const result = await importAndRequest(['/api/health', '/api/loans'], {
      ...PRODUCTION,
      MONGODB_URI: 'mongodb://127.0.0.1:1/unreachable',
    });

    const [health, loans] = JSON.parse(result.stdout).results;
    expect(health.status).toBe(200);
    expect(loans).toEqual({
      path: '/api/loans',
      status: 503,
      body: { status: 'error', message: 'The service is temporarily unavailable. Please try again in a few moments.' },
    });
  });

  it('throws instead of exiting when the configuration is invalid', async () => {
    const result = await runNode(
      ['-e', "try { require('./server.js') } catch (error) { console.log(error.name); process.exitCode = 3 }"],
      { env: { ...PRODUCTION, CLIENT_URL: '' } }
    );

    expect(result.code).toBe(3);
    expect(result.stdout.trim()).toBe('EnvValidationError');
  });
});
