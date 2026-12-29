const mongoose = require('mongoose');
const { Db } = require('mongodb');
const { connectDB } = require('../config/database');
const { anonymous } = require('./support/agents');
const { getDatabaseUri } = require('./support/database');
const { createUser } = require('./support/factories');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('health check', () => {
  it('reports that the API is running', async () => {
    const response = await anonymous().get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'success', environment: 'test' });
  });

  it('does not depend on the database', async () => {
    await mongoose.disconnect();

    await anonymous().get('/api/health').expect(200);
  });
});

describe('database availability', () => {
  const { connect } = mongoose;
  const connectToTestDatabase = () => connect.call(mongoose, getDatabaseUri());
  const unreachable = () => Object.assign(new Error('connect ECONNREFUSED'), { name: 'MongooseServerSelectionError' });

  it('returns 503 with a JSON error while the database is unreachable, and retries on the next request', async () => {
    await mongoose.disconnect();
    const connectSpy = vi
      .spyOn(mongoose, 'connect')
      .mockRejectedValueOnce(unreachable())
      .mockImplementationOnce(connectToTestDatabase);

    const unavailable = await anonymous().get('/api/loans');
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers['content-type']).toMatch(/json/);
    expect(unavailable.body).toEqual({
      status: 'error',
      message: 'The service is temporarily unavailable. Please try again in a few moments.',
    });

    // The failed attempt is not cached, so the next request connects. 401 means the request
    // passed the database check and reached authentication.
    await anonymous().get('/api/loans').expect(401);
    expect(connectSpy).toHaveBeenCalledTimes(2);
  });

  it('shares one connection attempt between requests that arrive at the same time', async () => {
    await mongoose.disconnect();
    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(connectToTestDatabase);

    const responses = await Promise.all([1, 2, 3].map(() => anonymous().get('/api/loans')));

    expect(responses.map(({ status }) => status)).toEqual([401, 401, 401]);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it('checks a connection that looks stale instead of opening another one', async () => {
    const user = await createUser();
    await connectDB(); // As at startup, or on the first request of a serverless instance.
    // Not mocked: a second connection would go to the unreachable placeholder and fail.
    const connectSpy = vi.spyOn(mongoose, 'connect');
    const commandSpy = vi.spyOn(Db.prototype, 'command');

    // Mongoose reports "disconnected" when it has missed two heartbeats, which also happens
    // when a serverless instance resumes after being frozen. Mongoose 8 detects that with
    // this internal field.
    mongoose.connection._lastHeartbeatAt = Date.now() - 60 * 1000;
    expect(mongoose.connection.readyState).toBe(mongoose.ConnectionStates.disconnected);

    for (let request = 1; request <= 2; request += 1) {
      const response = await anonymous().post('/api/auth/login').send({ email: user.email, password: 'Wrong!1a' });
      expect(response.status).toBe(401);
    }

    expect(commandSpy).toHaveBeenCalledWith({ ping: 1 });
    expect(connectSpy).not.toHaveBeenCalled();
  });

  it('opens a new connection after the old one was closed on purpose', async () => {
    await connectDB();
    await mongoose.disconnect();
    const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(connectToTestDatabase);

    await anonymous().get('/api/loans').expect(401);

    expect(connectSpy).toHaveBeenCalledTimes(1);
  });
});

describe('responses', () => {
  it('returns JSON for an unknown API route', async () => {
    const response = await anonymous().get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ status: 'fail', message: 'Route /api/does-not-exist not found' });
  });

  it('returns 400 for a request body that is not valid JSON', async () => {
    const response = await anonymous()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "a@example.com", ');

    expect(response.status).toBe(400);
    expect(response.body.status).toBe('error');
  });

  it('allows credentialed requests from CLIENT_URL', async () => {
    const response = await anonymous()
      .options('/api/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(response.status).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(response.headers['access-control-allow-credentials']).toBe('true');
  });

  it('sets security headers', async () => {
    const response = await anonymous().get('/api/health');

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers).not.toHaveProperty('x-powered-by');
  });
});

describe('rate limiting', () => {
  it('allows 20 login attempts per 15 minutes from one address', async () => {
    const attempt = () => anonymous().post('/api/auth/login').send({ email: 'nobody@example.com', password: 'x' });

    for (let count = 1; count <= 20; count += 1) {
      const response = await attempt();
      expect(response.status, `attempt ${count}`).toBe(401);
    }

    const limited = await attempt();
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      status: 'fail',
      message: 'Too many authentication attempts. Try again in 15 minutes.',
    });
  });
});
