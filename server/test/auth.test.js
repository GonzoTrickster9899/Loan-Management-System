const request = require('supertest');
const speakeasy = require('speakeasy');
const app = require('../app');
const ActivityLog = require('../models/ActivityLog');
const User = require('../models/User');
const { ROLES } = require('../config/roles');
const { hashToken } = require('../utils/tokenUtils');
const { agentFor, anonymous } = require('./support/agents');
const { buildRegistration, createUser, TEST_PASSWORD } = require('./support/factories');
const { lastEmailTo, getLinkToken } = require('./support/outbox');

const MINUTE = 60 * 1000;

const login = (email, password = TEST_PASSWORD) => anonymous().post('/api/auth/login').send({ email, password });

// Moves only the clock. Timers stay real, because the MongoDB driver needs them.
const advanceClock = (ms) => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ms });
};

const getCookie = (response, name) => {
  const cookie = (response.headers['set-cookie'] || []).find((value) => value.startsWith(`${name}=`));
  return cookie?.split(';')[0].slice(name.length + 1);
};

describe('registration and email verification', () => {
  it('registers an account, verifies the email address, and logs in', async () => {
    const registration = buildRegistration();
    const agent = request.agent(app);

    const registered = await agent.post('/api/auth/register').send(registration);
    expect(registered.status).toBe(201);
    expect(registered.body).toMatchObject({
      status: 'success',
      data: { user: { email: registration.email, role: ROLES.CUSTOMER, isEmailVerified: false } },
    });

    const beforeVerification = await login(registration.email);
    expect(beforeVerification.status).toBe(403);
    expect(beforeVerification.body.message).toMatch(/verify your email/i);

    const token = getLinkToken(lastEmailTo(registration.email), 'verify-email');
    const verified = await anonymous().get(`/api/auth/verify-email/${token}`);
    expect(verified.status).toBe(200);

    const loggedIn = await agent
      .post('/api/auth/login')
      .send({ email: registration.email, password: registration.password });
    expect(loggedIn.status).toBe(200);
    expect(getCookie(loggedIn, 'accessToken')).toBeTruthy();
    expect(getCookie(loggedIn, 'refreshToken')).toBeTruthy();

    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user).toMatchObject({ email: registration.email, isEmailVerified: true });

    const user = await User.findOne({ email: registration.email });
    const actions = await ActivityLog.find({ user: user._id }).sort('createdAt').distinct('action');
    expect(actions).toEqual(expect.arrayContaining(['REGISTER', 'EMAIL_VERIFIED', 'LOGIN']));
  });

  it('always creates a customer, whatever role the request asks for', async () => {
    const registration = buildRegistration({ role: ROLES.ADMIN, isEmailVerified: true });

    await anonymous().post('/api/auth/register').send(registration).expect(201);

    const user = await User.findOne({ email: registration.email });
    expect(user).toMatchObject({ role: ROLES.CUSTOMER, isEmailVerified: false });
  });

  it('rejects a weak password', async () => {
    const response = await anonymous()
      .post('/api/auth/register')
      .send(buildRegistration({ password: 'password', confirmPassword: 'password' }));

    expect(response.status).toBe(400);
    expect(response.body.errors).toContainEqual(expect.objectContaining({ field: 'password' }));
  });

  it('rejects an expired verification link', async () => {
    const registration = buildRegistration();
    await anonymous().post('/api/auth/register').send(registration).expect(201);
    const token = getLinkToken(lastEmailTo(registration.email), 'verify-email');

    advanceClock(24 * 60 * MINUTE + 1000);

    await anonymous().get(`/api/auth/verify-email/${token}`).expect(400);
  });
});

describe('account lockout', () => {
  it('locks the account for 30 minutes after 5 failed logins', async () => {
    const { email } = await createUser();

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const failed = await login(email, 'Wrong!Passw0rd');
      expect(failed.status).toBe(401);
    }

    // The correct password is refused while the account is locked.
    const locked = await login(email);
    expect(locked.status).toBe(423);
    expect(locked.body.message).toMatch(/temporarily locked/i);

    advanceClock(31 * MINUTE);

    await login(email).expect(200);
    expect(await User.findOne({ email })).toMatchObject({ loginAttempts: 0, lockUntil: undefined });
  });

  it('resets the count after a successful login', async () => {
    const { email } = await createUser();

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await login(email, 'Wrong!Passw0rd').expect(401);
    }
    await login(email).expect(200);
    await login(email, 'Wrong!Passw0rd').expect(401);

    await login(email).expect(200);
  });
});

describe('refresh token rotation', () => {
  const refresh = (token) => anonymous().post('/api/auth/refresh').set('Cookie', `refreshToken=${token}`);

  it('replaces the refresh token, and revokes every session when an old one is reused', async () => {
    const { email } = await createUser();
    const oldToken = getCookie(await login(email), 'refreshToken');

    // A token's timestamp is in whole seconds, so move to a new second to get a new token.
    advanceClock(2000);

    const rotated = await refresh(oldToken);
    expect(rotated.status).toBe(200);
    const newToken = getCookie(rotated, 'refreshToken');
    expect(newToken).toBeTruthy();
    expect(newToken).not.toBe(oldToken);

    // Only the hash of the new token is stored.
    const { refreshTokens } = await User.findOne({ email });
    expect(refreshTokens.map(({ token }) => token)).toEqual([hashToken(newToken)]);

    const reused = await refresh(oldToken);
    expect(reused.status).toBe(401);
    expect(reused.body.message).toMatch(/reuse detected/i);

    // Reuse means the token may be stolen, so the new session ends too.
    await refresh(newToken).expect(401);
    expect((await User.findOne({ email })).refreshTokens).toHaveLength(0);
  });

  it('rejects a missing or invalid refresh token', async () => {
    await anonymous().post('/api/auth/refresh').expect(401);
    await refresh('not-a-token').expect(401);
  });
});

describe('two-factor login', () => {
  const createUserWith2FA = async () => {
    const secret = speakeasy.generateSecret({ length: 20 }).base32;
    const user = await createUser(ROLES.CUSTOMER, { twoFactorEnabled: true, twoFactorSecret: secret });
    const getCode = () => speakeasy.totp({ secret, encoding: 'base32' });

    return { user, getCode, getWrongCode: () => (getCode() === '000000' ? '111111' : '000000') };
  };

  const verify2FA = (body) => anonymous().post('/api/auth/verify-2fa').send(body);

  it('sets the auth cookies only after both the password and a valid code', async () => {
    const { user, getCode, getWrongCode } = await createUserWith2FA();

    const passwordStep = await login(user.email);
    expect(passwordStep.body).toMatchObject({ requires2FA: true, tempToken: expect.any(String) });
    expect(passwordStep.headers['set-cookie']).toBeUndefined();

    // SEC-01 removes userId from the contract. Until then, the API needs it.
    const { userId, tempToken } = passwordStep.body;
    await verify2FA({ userId, tempToken, token: getWrongCode() }).expect(401);

    const codeStep = await verify2FA({ userId, tempToken, token: getCode() });
    expect(codeStep.status).toBe(200);
    expect(getCookie(codeStep, 'accessToken')).toBeTruthy();
  });

  it.skip('SEC-01: rejects a valid code when the password step was skipped', async () => {
    const { user, getCode } = await createUserWith2FA();

    const response = await verify2FA({ userId: user._id, token: getCode() });

    expect(response.status).toBe(401);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it.skip('SEC-01: rejects a valid code sent with the wrong temp token', async () => {
    const { user, getCode } = await createUserWith2FA();
    const { userId } = (await login(user.email)).body;

    await verify2FA({ userId, tempToken: 'f'.repeat(64), token: getCode() }).expect(401);
  });

  it.skip('SEC-01: rejects a temp token older than 5 minutes', async () => {
    const { user, getCode } = await createUserWith2FA();
    const { userId, tempToken } = (await login(user.email)).body;

    advanceClock(5 * MINUTE + 1000);

    await verify2FA({ userId, tempToken, token: getCode() }).expect(401);
  });

  it.skip('SEC-01: rejects the sixth attempt, even with a valid code', async () => {
    const { user, getCode, getWrongCode } = await createUserWith2FA();
    const { userId, tempToken } = (await login(user.email)).body;

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await verify2FA({ userId, tempToken, token: getWrongCode() }).expect(401);
    }

    const sixth = await verify2FA({ userId, tempToken, token: getCode() });
    expect(sixth.status).not.toBe(200);
    expect(sixth.headers['set-cookie']).toBeUndefined();
  });

  it.skip('SEC-01: does not return the user id from the password step', async () => {
    const { user } = await createUserWith2FA();

    const { body } = await login(user.email);

    expect(body.requires2FA).toBe(true);
    expect(JSON.stringify(body)).not.toContain(user._id.toString());
  });
});

describe('authentication', () => {
  it('requires a session for protected routes', async () => {
    for (const path of ['/api/auth/me', '/api/loans', '/api/customers', '/api/users']) {
      const response = await anonymous().get(path);
      expect(response.status, path).toBe(401);
    }
  });

  it('keeps the session across requests until logout', async () => {
    const agent = await agentFor(ROLES.CUSTOMER);

    await agent.get('/api/auth/me').expect(200);
    await agent.post('/api/auth/logout').expect(200);
    await agent.get('/api/auth/me').expect(401);
  });
});
