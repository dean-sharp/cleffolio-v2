import { runApp } from './start.ts';

process.exitCode = await runApp(process.env);
