import type { ConfirmPurpose } from '@cleffolio/contracts';

const minute = 60_000;
/** How long someone may take at the provider. */
export const tripLimit = 10 * minute;
/** How long signing in again stands in for a password. */
const confirmationLimit = 5 * minute;

/** Why someone who is signed in went to the provider. */
export type Trip = {
  /** The session they left from, which is the only one that may finish this. */
  sessionKey: string;
  userId: string;
} & ({ purpose: 'link'; passwordHash: string } | { purpose: ConfirmPurpose });

export type ProviderTrips = ReturnType<typeof createProviderTrips>;

/**
 * Remembers who has proved who they are, and what for. Kept on the server, because someone at a
 * browser that was left signed in can change its cookies. Only in memory, so a restart means starting
 * again.
 */
export function createProviderTrips() {
  const trips = new Map<string, Trip & { endsAt: number }>();
  const confirmations = new Map<string, number>();

  function forgetOld(): void {
    const now = Date.now();
    for (const [state, { endsAt }] of trips) if (endsAt <= now) trips.delete(state);
    for (const [key, endsAt] of confirmations) if (endsAt <= now) confirmations.delete(key);
  }

  return {
    /** `state` is the random text that the provider sends back. */
    start(state: string, trip: Trip): void {
      forgetOld();
      trips.set(state, { ...trip, endsAt: Date.now() + tripLimit });
    },

    /** Gives a trip once. */
    take(state: string): Trip | undefined {
      forgetOld();
      const trip = trips.get(state);
      trips.delete(state);
      return trip;
    },

    /**
     * Records when the user of a session last signed in at the provider. Gives false if that is too
     * long ago to count.
     */
    confirm(sessionKey: string, signedInAt: number): boolean {
      const now = Date.now();
      // The provider's clock may be ahead, which must not give anyone longer.
      const endsAt = Math.min(signedInAt, now) + confirmationLimit;
      if (endsAt <= now) return false;
      confirmations.set(sessionKey, endsAt);
      return true;
    },

    isConfirmed(sessionKey: string): boolean {
      forgetOld();
      return confirmations.has(sessionKey);
    },
  };
}
