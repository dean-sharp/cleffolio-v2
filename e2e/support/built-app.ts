import path from 'node:path';

/** Where the end-to-end tests run the built app, beside the development servers. */
export const builtAppUrl = 'http://127.0.0.1:3100';

/** Playwright empties `test-results` before each run, so the app starts without users. */
export const builtAppData = path.join(import.meta.dirname, '../../test-results/built-app-data');
