import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:5173' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  // A server that is already running may belong to another checkout, so fail instead.
  webServer: [
    { command: 'pnpm dev', url: 'http://localhost:5173', reuseExistingServer: false },
    {
      // Built, because the development server is slow to send the two engines the first time.
      command: 'pnpm --filter @cleffolio/score-viewer demo:built',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
    },
  ],
});
