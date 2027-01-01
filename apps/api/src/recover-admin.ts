import { recoverAdmin } from './admin-recovery.ts';
import { logCrashes } from './crash.ts';

logCrashes();
const { stdin: input, stdout: output } = process;
const { ok, message } = await recoverAdmin(process.argv.slice(2), process.env, { input, output });
(ok ? process.stdout : process.stderr).write(`${message}\n`);
process.exitCode = ok ? 0 : 1;
