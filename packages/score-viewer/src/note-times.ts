/**
 * How far apart the engines can put the same note, in ticks. They round differently, and a file can
 * be slightly off itself. It is less than any two notes in real music, and too short to hear.
 */
const TOLERANCE = 24;

/** A run of grace notes, by when each one is played. */
export type GraceTimes = readonly number[];

interface Moment {
  /** Where it is written, from the start of the bar. */
  written: number;
  /** When the notes written there are played. Grace notes in one voice can delay it. */
  played: Set<number>;
  graces: GraceTimes[];
}

/**
 * When the notes of one bar are played, by where they are written.
 *
 * The two differ around grace notes, and each engine has its own rules for them. alphaTab makes the
 * sound, so its times are the ones that count, whichever engine draws the score.
 */
export class BarTimes {
  readonly #moments: Moment[] = [];
  readonly #endings: GraceTimes[] = [];

  addNote(written: number, played: number): void {
    this.#momentAt(written).played.add(played);
  }

  addGraces(written: number, played: GraceTimes): void {
    this.#momentAt(written).graces.push(played);
  }

  /** Adds grace notes at the end of the bar, with no note after them. */
  addEnding(played: GraceTimes): void {
    this.#endings.push(played);
  }

  /** When notes are played, or nothing if alphaTab has no notes there. */
  playedAt(written: number): number[] {
    return [...(this.#find(written)?.played ?? [])];
  }

  /** When a run of grace notes of this length is played, if alphaTab has one here. */
  gracesAt(written: number, count: number): GraceTimes | undefined {
    return this.#find(written)?.graces.find((times) => times.length === count);
  }

  /** When a run of grace notes of this length at the end of the bar is played. */
  endingOf(count: number): GraceTimes | undefined {
    return this.#endings.find((times) => times.length === count);
  }

  #find(written: number): Moment | undefined {
    let nearest: Moment | undefined;
    let distance = TOLERANCE;
    for (const moment of this.#moments) {
      const next = Math.abs(moment.written - written);
      if (next >= distance) continue;
      nearest = moment;
      distance = next;
    }
    return nearest;
  }

  #momentAt(written: number): Moment {
    const found = this.#moments.find((moment) => moment.written === written);
    if (found) return found;
    const moment: Moment = { written, played: new Set(), graces: [] };
    this.#moments.push(moment);
    return moment;
  }
}
