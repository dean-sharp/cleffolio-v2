import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { ConfigError, readConfig } from '../../apps/api/src/config.ts';
import { hashPassword } from '../../apps/api/src/passwords.ts';
import { password as passwordRule } from '../../packages/contracts/src/index.ts';
import { DatabaseStartupError } from '../../packages/db/src/index.ts';
import { seedUsers } from '../../packages/db/src/seed.ts';

/** `SEED_PASSWORD`, or a new one that is random and has every kind of character the rule asks for. */
function choosePassword({ SEED_PASSWORD: chosen }: NodeJS.ProcessEnv): string {
  if (!chosen) return `${randomBytes(12).toString('base64url')}-Aa1`;
  const { error } = passwordRule.safeParse(chosen);
  if (!error) return chosen;
  const problems = error.issues.map(({ message }) => message).join('. ');
  throw new ConfigError(`SEED_PASSWORD must follow the password rule. ${problems}.`);
}

/** Adds the sample data to the database that the API would use. Returns a message, and whether it worked. */
export async function seed(env: NodeJS.ProcessEnv): Promise<{ ok: boolean; message: string }> {
  try {
    const password = choosePassword(env);
    const result = await seedUsers(readConfig(env).database, () => hashPassword(password));
    if (!result.ok) {
      return {
        ok: false,
        message:
          'This database has users that aren’t sample ones, so it has not been changed. To use another database, set DATA_DIR or DATABASE_URL.',
      };
    }
    const added = result.added.length
      ? `Added ${result.added.join(', ')}.`
      : 'The sample users are already there.';
    const now = env.SEED_PASSWORD ? 'the one in SEED_PASSWORD' : password;
    return { ok: true, message: `${added} The password of every sample user is now ${now}` };
  } catch (error) {
    if (!(error instanceof DatabaseStartupError || error instanceof ConfigError)) throw error;
    return { ok: false, message: error.message };
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const { ok, message } = await seed(process.env);
  if (ok) {
    console.log(message);
  } else {
    console.error(message);
    process.exitCode = 1;
  }
}
