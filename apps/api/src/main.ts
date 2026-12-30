import { DatabaseStartupError } from '@cleffolio/db';
import { startApp } from './start.ts';

try {
  await startApp(process.env, '127.0.0.1', 3000);
} catch (error) {
  if (!(error instanceof DatabaseStartupError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
}
