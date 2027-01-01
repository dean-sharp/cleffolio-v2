import { password as passwordRule } from '@cleffolio/contracts';
import { DatabaseError, DatabaseStartupError, openDatabase, type Database } from '@cleffolio/db';
import { ConfigError, readConfig } from './config.ts';
import { openHiddenPrompt } from './hidden-prompt.ts';
import { temporaryPassword } from './temporary-passwords.ts';

interface Terminal {
  input: NodeJS.ReadableStream & { isTTY?: boolean };
  output: NodeJS.WritableStream;
}

/** The message is for the person at the terminal. */
interface Outcome {
  ok: boolean;
  message: string;
}

const refuse = (message: string): Outcome => ({ ok: false, message });

const usage = `Gets someone back into an admin account. Use one of:
  recover-admin.ts reset-password <username>   Gives an admin a temporary password, which it asks for.
                                               It replaces signing in through a provider
  recover-admin.ts promote <username>          Makes a user an admin
Both also sign that person out everywhere, and make the account active if it was disabled. If it is
waiting for approval and uses a provider, only promote does, so run that first.`;

// Without the name, in case someone typed a password there.
const noSuchUser = refuse('There is no user with that username. Nothing has been changed.');

const stillWaiting = refuse(
  'That account signs in through a provider and is waiting for approval. Use promote first, which also approves it. Nothing has been changed.',
);

/**
 * A lost connection is a plain error, which would be taken for a bug. The message is safe to show,
 * because the database package leaves out the values.
 */
async function run<T>(query: Promise<T>): Promise<T> {
  try {
    return await query;
  } catch (error) {
    throw error instanceof Error ? new DatabaseError(error.message) : error;
  }
}

/** Asks until the password follows the rule and was typed the same twice. Undefined if they stop. */
async function askForPassword({ input, output }: Terminal): Promise<string | undefined> {
  const prompt = openHiddenPrompt(input, output);
  try {
    for (;;) {
      const text = await prompt.ask('New temporary password (not shown): ');
      if (text === undefined) return undefined;
      const { error } = passwordRule.safeParse(text);
      if (error) {
        output.write(`${error.issues.map(({ message }) => message).join('\n')}\n`);
        continue;
      }
      const repeated = await prompt.ask('The same password again: ');
      if (repeated === undefined) return undefined;
      if (repeated === text) return text;
      output.write('The two were different. Try again.\n');
    }
  } finally {
    prompt.close();
  }
}

async function recover(
  database: Database,
  action: 'reset-password' | 'promote',
  username: string,
  terminal: Terminal,
): Promise<Outcome> {
  const user = await run(database.users.findByUsername(username));
  if (!user) return noSuchUser;

  if (action === 'promote') {
    const updated = await run(database.users.update(user.id, { role: 'admin', status: 'active' }));
    if (!updated.ok) {
      // They were deleted in the app in the meantime.
      if (updated.error === 'not_found') return noSuchUser;
      throw new Error('The account could not be recovered');
    }
    // Only now. `sessions.start` relies on this order.
    await run(database.sessions.deleteForUser(user.id));
    return {
      ok: true,
      message: `${user.username} is now an active admin, and signs in the same way as before. They have been signed out everywhere.`,
    };
  }

  if (user.role !== 'admin') {
    return refuse('That user is not an admin. Use promote first. Nothing has been changed.');
  }
  const usesProvider = user.passwordHash === null;
  if (usesProvider && user.status === 'pending') return stillWaiting;
  if (usesProvider) {
    terminal.output.write(
      `${user.username} signs in through a provider. A password replaces that for good: the provider will no longer open this account. To stop, press Ctrl+C.\n`,
    );
  }
  const password = await askForPassword(terminal);
  if (password === undefined) return refuse('Stopped. Nothing has been changed.');

  const changes = await temporaryPassword(password);
  const updated = await run(database.users.setPassword(user.id, { ...changes, status: 'active' }));
  if (!updated.ok) return updated.error === 'not_found' ? noSuchUser : stillWaiting;
  const replaced = usesProvider
    ? ' It replaces the provider, which no longer opens this account.'
    : '';
  return {
    ok: true,
    message: `${user.username} has a new password. It works for 7 days, and has to be changed after signing in.${replaced} They have been signed out everywhere.`,
  };
}

/** Works beside a running app, on the database that the same settings give it. */
export async function recoverAdmin(
  args: string[],
  env: NodeJS.ProcessEnv,
  terminal: Terminal,
): Promise<Outcome> {
  const [action, username, ...rest] = args;
  if ((action !== 'reset-password' && action !== 'promote') || !username || rest.length > 0) {
    return refuse(usage);
  }
  if (action === 'reset-password' && !terminal.input.isTTY) {
    return refuse('The password has to be typed in a terminal. Use docker exec with -it.');
  }
  try {
    const database = await openDatabase(readConfig(env).database);
    try {
      return await recover(database, action, username, terminal);
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof DatabaseStartupError || error instanceof ConfigError) {
      return refuse(error.message);
    }
    if (error instanceof DatabaseError) {
      return refuse(
        `The database failed: ${error.message}. The change may be incomplete, so run this again once the database works.`,
      );
    }
    throw error;
  }
}
