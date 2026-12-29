import { defineConfig, devices } from '@playwright/test';

// Separate ports, so the tests never reuse a development server and its database.
const API_PORT = 5100;
const CLIENT_PORT = 5273;
const CLIENT_URL = `http://localhost:${CLIENT_PORT}`;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: CLIENT_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e/support/start-api.cjs',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { E2E_API_PORT: String(API_PORT), E2E_CLIENT_URL: CLIENT_URL },
      // The first run on a machine downloads MongoDB, about 600 MB.
      timeout: 10 * 60 * 1000,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --port ${CLIENT_PORT} --strictPort`,
      cwd: 'client',
      url: CLIENT_URL,
      env: { VITE_API_URL: `http://localhost:${API_PORT}/api` },
      timeout: 60 * 1000,
      reuseExistingServer: false,
    },
  ],
});
