import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { builtAppData, builtAppUrl } from './e2e/support/built-app.ts';
import { signedInState } from './e2e/support/people.ts';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: 'http://localhost:5173' },
  projects: [
    // Sets both apps up in the browser, because nothing else can be reached before that.
    { name: 'setup', testMatch: 'setup.ts', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'chromium',
      dependencies: ['setup'],
      use: { ...devices['Desktop Chrome'], storageState: signedInState },
    },
  ],
  // A server that is already running may belong to another checkout, so fail instead.
  webServer: [
    {
      command: 'pnpm dev',
      // Through the web app's server, so this waits for the API as well.
      url: 'http://localhost:5173/api/health/ready',
      // Not the developer's own data. The setup test needs a database without users.
      env: {
        DATA_DIR: path.join(import.meta.dirname, 'test-results/dev-data'),
        DATABASE_URL: '',
        ALLOW_HTTP: '',
      },
      reuseExistingServer: false,
    },
    {
      // The app as it is installed: the API serving the built web app.
      command: 'pnpm build && pnpm start',
      url: `${builtAppUrl}/api/health/ready`,
      // Every setting that says where it runs or keeps data, so none comes from the environment.
      env: {
        HOST: new URL(builtAppUrl).hostname,
        PORT: new URL(builtAppUrl).port,
        DATA_DIR: builtAppData,
        DATABASE_URL: '',
        ALLOW_HTTP: '',
      },
      reuseExistingServer: false,
    },
    {
      // Built, because the development server is slow to send the two engines the first time.
      command: 'pnpm --filter @cleffolio/score-viewer demo:built',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
    },
  ],
});
