const { ROLES } = require('../config/roles');
const { agentFor, anonymous } = require('./support/agents');
const { createUser } = require('./support/factories');

describe('user list', () => {
  it('returns every user to an admin, without passwords', async () => {
    const admin = await agentFor(ROLES.ADMIN);
    const borrower = await createUser(ROLES.CUSTOMER);

    const response = await admin.get('/api/users');

    expect(response.status).toBe(200);
    expect(response.body.data.pagination.total).toBe(2);
    expect(response.body.data.users.map(({ email }) => email).sort()).toEqual(
      [admin.user.email, borrower.email].sort()
    );
    response.body.data.users.forEach((user) => {
      expect(user).not.toHaveProperty('password');
      expect(user).not.toHaveProperty('twoFactorSecret');
    });
  });

  it('filters by role', async () => {
    const admin = await agentFor(ROLES.ADMIN);
    const manager = await createUser(ROLES.MANAGER);

    const response = await admin.get('/api/users').query({ role: ROLES.MANAGER });

    expect(response.body.data.users.map(({ _id }) => _id)).toEqual([manager.id]);
  });

  it.each([ROLES.LOAN_OFFICER, ROLES.MANAGER, ROLES.CUSTOMER])('returns 403 to a %s', async (role) => {
    const agent = await agentFor(role);

    const response = await agent.get('/api/users');

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('data');
  });

  it('returns 401 without a session', async () => {
    await anonymous().get('/api/users').expect(401);
  });
});
