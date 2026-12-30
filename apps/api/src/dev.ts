import { logCrashes } from './crash.ts';
import { runApp } from './start.ts';

logCrashes();
// The address that the web app's development server sends `/api` to, whatever the environment says.
process.exitCode = await runApp({ ...process.env, HOST: '127.0.0.1', PORT: '3000' });
