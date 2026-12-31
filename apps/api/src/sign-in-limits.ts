const window = 15 * 60_000;
const pairLimit = 5;
const addressLimit = 20;

interface Count {
  limit: number;
  /** When each recent failure happened. */
  failures: number[];
  /** Passwords being checked now. Each may turn out to be a failure, so they take up room too. */
  checking: number;
  blockedUntil: number;
}

export type SignInLimits = ReturnType<typeof createSignInLimits>;

/**
 * Slows down guessing, as in "Failed sign-ins" in `docs/spec/02-web-functional.md`. The counts are
 * only in memory, so everything that checks a password has to share one of these.
 */
export function createSignInLimits() {
  const counts = new Map<string, Count>();

  function forgetOldFailures(now: number): void {
    for (const [key, count] of counts) {
      count.failures = count.failures.filter((time) => time > now - window);
      if (count.failures.length === 0 && count.checking === 0 && count.blockedUntil <= now) {
        counts.delete(key);
      }
    }
  }

  return {
    /**
     * Runs `isRight`, which checks a password, unless there were too many failures. A username of
     * null, for a name that nobody can have, counts only towards the address.
     */
    async attempt(
      address: string,
      username: string | null,
      isRight: () => Promise<boolean>,
    ): Promise<'right' | 'wrong' | 'too_many_attempts'> {
      const startedAt = Date.now();
      forgetOldFailures(startedAt);

      const find = (key: string, limit: number): [string, Count] => [
        key,
        counts.get(key) ?? { limit, failures: [], checking: 0, blockedUntil: 0 },
      ];
      const affected = [find(address, addressLimit)];
      // Neither part can have a space in it, so no two pairs share a key.
      if (username !== null) affected.push(find(`${address} ${username}`, pairLimit));

      const isFull = ({ limit, failures, checking, blockedUntil }: Count) =>
        blockedUntil > startedAt || failures.length + checking >= limit;
      if (affected.some(([, count]) => isFull(count))) return 'too_many_attempts';

      // Nothing may wait between the check above and this, or attempts at the same moment would all
      // get through.
      for (const [key, count] of affected) {
        count.checking += 1;
        counts.set(key, count);
      }
      let outcome: 'right' | 'wrong' | undefined;
      try {
        outcome = (await isRight()) ? 'right' : 'wrong';
        return outcome;
      } finally {
        const now = Date.now();
        for (const [, count] of affected) {
          count.checking -= 1;
          if (outcome !== 'wrong') continue;
          count.failures = [...count.failures.filter((time) => time > now - window), now];
          if (count.failures.length >= count.limit) count.blockedUntil = now + window;
        }
      }
    },
  };
}

export const tooManyAttemptsBody = {
  code: 'too_many_attempts',
  message: 'Too many failed attempts. Try again in 15 minutes',
} as const;
