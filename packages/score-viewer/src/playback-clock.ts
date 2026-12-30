import { TICKS_PER_QUARTER } from './score-layout.ts';

/** Reports come about every 50 ms. After this long without one, the sound has probably stalled. */
const LONGEST_GAP_MS = 200;
/** A report this far behind the estimate is a real delay, not a late message. */
const LARGEST_LATENESS_MS = 60;
/** How much of a smaller lateness to accept from each report. */
const LATENESS_SHARE = 0.05;

export interface PositionReport {
  tick: number;
  /** The tempo being played, after any speed change. */
  bpm: number;
  /** Whether the position was set, rather than reached by playing. */
  isSeek: boolean;
}

/**
 * Works out what is being heard at any moment from the player's occasional reports.
 *
 * It waits for a report that the sound has moved on before it moves, so the cursor can't start
 * before the first note. Times are in milliseconds, on the clock of `performance.now()`.
 */
export class PlaybackClock {
  #playing = false;
  #tick = 0;
  /** Set only while sound is known to be coming out. */
  #anchor: { at: number; ticksPerMs: number } | undefined;

  setPlaying(playing: boolean, now: number): void {
    if (playing === this.#playing) return;
    this.holdAt(this.tickAt(now));
    this.#playing = playing;
  }

  /** Stays at a tick until the sound is reported to have moved on from it. */
  holdAt(tick: number): void {
    this.#tick = tick;
    this.#anchor = undefined;
  }

  report({ tick, bpm, isSeek }: PositionReport, now: number): void {
    if (!this.#playing || isSeek) {
      this.holdAt(tick);
      return;
    }

    const ticksPerMs = (bpm * TICKS_PER_QUARTER) / 60_000;
    if (!this.#anchor) {
      if (tick <= this.#tick) return;
      this.#tick = tick;
    } else {
      // A report can arrive late but never early, so the earliest ones are the most accurate.
      const estimate = this.#tick + (now - this.#anchor.at) * this.#anchor.ticksPerMs;
      const lateness = estimate - tick;
      const believable = lateness > 0 && lateness < LARGEST_LATENESS_MS * ticksPerMs;
      this.#tick = believable ? estimate - lateness * LATENESS_SHARE : tick;
    }
    this.#anchor = { at: now, ticksPerMs };
  }

  tickAt(now: number): number {
    if (!this.#anchor) return this.#tick;
    const elapsed = Math.min(Math.max(now - this.#anchor.at, 0), LONGEST_GAP_MS);
    return this.#tick + elapsed * this.#anchor.ticksPerMs;
  }
}
