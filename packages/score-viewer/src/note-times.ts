/** How far apart the engines can be after rounding the same time, in ticks. */
const ROUNDING = 2;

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

  addNote(written: number, played: number): void {
    this.#momentAt(written).played.add(played);
  }

  addGraces(written: number, played: GraceTimes): void {
    this.#momentAt(written).graces.push(played);
  }

  /** When notes are played. The written time stands in for notes that alphaTab doesn't have. */
  playedAt(written: number): number[] {
    const played = this.#find(written)?.played;
    return played && played.size > 0 ? [...played] : [written];
  }

  /** When a run of grace notes of this length is played, if alphaTab has one here. */
  gracesAt(written: number, count: number): GraceTimes | undefined {
    return this.#find(written)?.graces.find((times) => times.length === count);
  }

  #find(written: number): Moment | undefined {
    return this.#moments.find((moment) => Math.abs(moment.written - written) <= ROUNDING);
  }

  #momentAt(written: number): Moment {
    const found = this.#find(written);
    if (found) return found;
    const moment: Moment = { written, played: new Set(), graces: [] };
    this.#moments.push(moment);
    return moment;
  }
}
