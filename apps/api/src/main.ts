import { logCrashes } from './crash.ts';
import { runApp } from './start.ts';

logCrashes();
process.exitCode = await runApp(process.env);
