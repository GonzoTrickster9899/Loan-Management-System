import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    globalSetup: ['./test/global-setup.js'],
    setupFiles: ['./test/setup.js'],
    // The first run on a machine downloads MongoDB, about 600 MB.
    hookTimeout: 10 * 60 * 1000,
    // The server is CommonJS, so tests load it with require(), which loads each module
    // once. Importing it through Vitest would load a second copy, and Mongoose would fail
    // with OverwriteModelError. Vitest cannot be loaded with require(), so use its globals.
    globals: true,
    // Each test file runs in its own process, with its own app, database, and rate limits.
    pool: 'forks',
    testTimeout: 20 * 1000,
    coverage: {
      provider: 'v8',
      include: ['app.js', 'server.js', '{config,controllers,middleware,models,routes,utils}/**/*.js'],
      reporter: ['text', 'html'],
    },
  },
});
