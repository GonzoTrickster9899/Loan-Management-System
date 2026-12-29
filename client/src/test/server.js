import { setupServer } from 'msw/node';

// A fake API. Each test adds the responses it needs with server.use(...). A request
// without a response fails the test, so no test depends on an API it did not declare.
export const server = setupServer();
