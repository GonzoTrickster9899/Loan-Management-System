const request = require('supertest');
const app = require('../../app');
const { createUser, TEST_PASSWORD } = require('./factories');

// Creates a user with this role and logs in through the API. The agent sends the auth
// cookies with every request, and agent.user is the user it logged in as.
const agentFor = async (role, overrides = {}) => {
  const user = await createUser(role, overrides);
  const agent = request.agent(app);
  const response = await agent.post('/api/auth/login').send({ email: user.email, password: TEST_PASSWORD });

  if (response.status !== 200) {
    throw new Error(`agentFor('${role}') could not log in: ${response.status} ${response.body.message}`);
  }

  agent.user = user;
  return agent;
};

// A client that is not logged in.
const anonymous = () => request(app);

module.exports = { agentFor, anonymous };
