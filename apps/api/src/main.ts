import { runApp } from './start.ts';

process.exitCode = await runApp(process.env, '127.0.0.1', 3000);
