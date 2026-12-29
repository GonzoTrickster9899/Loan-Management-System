const { Writable } = require('stream');
const express = require('express');
const request = require('supertest');
const { createLogger, createRequestLogger, redactUrl } = require('../config/logger');
const errorHandler = require('../middleware/errorHandler');
const { AppError } = require('../utils/apiHelpers');

const SECRET = 'Leaked-Secret-Value-42';

const createSink = () => {
  const lines = [];
  const stream = new Writable({
    write(chunk, encoding, callback) {
      lines.push(
        ...chunk
          .toString()
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line))
      );
      callback();
    },
  });
  return { lines, logger: createLogger({ destination: stream, level: 'info' }) };
};

// A small app with the same request logger, body parser, and error handler as the real one.
const createLoggedApp = (logger) => {
  const app = express();
  app.use(createRequestLogger(logger));
  app.use(express.json());
  app.post('/api/auth/login', (req, res) => res.status(401).json({ status: 'fail' }));
  app.get('/api/auth/verify-email/:token', (req, res) => res.json({ status: 'success' }));
  app.get('/api/fail', () => {
    throw Object.assign(new AppError('Something broke', 500), { body: { password: SECRET } });
  });
  app.use(errorHandler);
  return app;
};

describe('log redaction', () => {
  it.each([
    ['at the top level', { password: SECRET }],
    ['one level down', { body: { password: SECRET, refreshToken: SECRET } }],
    ['two levels down', { upstream: { headers: { authorization: SECRET, cookie: SECRET } } }],
    ['three levels down', { a: { b: { c: { twoFactorSecret: SECRET } } } }],
    ['inside an array', { documents: [{ fileData: SECRET }] }],
    ['in a hyphenated key', { upstream: { headers: { 'set-cookie': [SECRET] } } }],
  ])('hides sensitive values %s', (_where, entry) => {
    const { lines, logger } = createSink();

    logger.info(entry, 'test');

    expect(JSON.stringify(lines)).not.toContain(SECRET);
    expect(JSON.stringify(lines)).toContain('[Redacted]');
  });

  it('logs no headers for a request or a response', () => {
    const { lines, logger } = createSink();

    logger.info({
      req: { method: 'GET', url: '/api/me', headers: { authorization: SECRET, referer: SECRET } },
      res: { statusCode: 200, headersSent: true, headers: { 'set-cookie': [SECRET] } },
    });

    expect(lines[0].req).toEqual({ method: 'GET', url: '/api/me' });
    expect(lines[0].res).toEqual({ statusCode: 200 });
    expect(JSON.stringify(lines)).not.toContain(SECRET);
  });

  it.each([
    ['/api/auth/verify-email/abc123', '/api/auth/verify-email/[Redacted]'],
    ['/api/auth/reset-password/abc123?x=1', '/api/auth/reset-password/[Redacted]?x=1'],
    ['/api/x?token=abc&page=2', '/api/x?token=[Redacted]&page=2'],
    ['/api/x?page=2&refreshToken=abc', '/api/x?page=2&refreshToken=[Redacted]'],
    ['/api/loans?page=2', '/api/loans?page=2'],
  ])('hides tokens in the URL %s', (url, expected) => {
    expect(redactUrl(url)).toBe(expected);
  });
});

describe('request logging', () => {
  it('logs the method, URL, and status, without headers or cookies', async () => {
    const { lines, logger } = createSink();

    await request(createLoggedApp(logger))
      .post('/api/auth/login')
      .set('Authorization', `Bearer ${SECRET}`)
      .set('Cookie', `refreshToken=${SECRET}`)
      .send({ email: 'a@example.com', password: SECRET });

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      level: 40,
      msg: expect.stringMatching(/^POST \/api\/auth\/login 401 \d+ms$/),
      req: { id: expect.any(String), method: 'POST', url: '/api/auth/login' },
      res: { statusCode: 401 },
    });
    expect(lines[0].req).not.toHaveProperty('headers');
    expect(JSON.stringify(lines)).not.toContain(SECRET);
  });

  it('hides the token in an email verification link', async () => {
    const { lines, logger } = createSink();

    await request(createLoggedApp(logger)).get(`/api/auth/verify-email/${SECRET}`);

    expect(lines[0].req.url).toBe('/api/auth/verify-email/[Redacted]');
    expect(JSON.stringify(lines)).not.toContain(SECRET);
  });

  it('logs an error with its message and stack, but not its other properties', async () => {
    const { lines, logger } = createSink();

    await request(createLoggedApp(logger)).get('/api/fail').expect(500);

    expect(lines[0]).toMatchObject({
      level: 50,
      err: { type: 'AppError', message: 'Something broke', statusCode: 500, stack: expect.any(String) },
    });
    expect(lines[0].err).not.toHaveProperty('body');
    expect(JSON.stringify(lines)).not.toContain(SECRET);
  });

  it('does not log the content of a request body that is not valid JSON', async () => {
    const { lines, logger } = createSink();

    await request(createLoggedApp(logger))
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(`{"password": "${SECRET}" oops`)
      .expect(400);

    expect(lines[0].err).toEqual({ type: 'SyntaxError', message: 'Request body is not valid JSON', statusCode: 400 });
    expect(JSON.stringify(lines)).not.toContain(SECRET);
  });
});
