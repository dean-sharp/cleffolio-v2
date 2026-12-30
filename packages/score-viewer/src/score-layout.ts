/** Ticks in a quarter note, as alphaTab counts them. Every tick in this package uses this scale. */
export const TICKS_PER_QUARTER = 960;

/** Where one bar was drawn, in CSS pixels from the top left of the notation. */
export interface BarLayout {
  /** The row of music the bar is on, counted from 0. */
  system: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Where the notes and rests are, by their time from the start of the bar. */
  onsets: readonly Onset[];
}

export interface Onset {
  ticks: number;
  x: number;
}

/** One entry for each written bar, in order. */
export type ScoreLayout = readonly BarLayout[];

/** One bar as it is played. A repeated bar has one entry for each time through. */
export interface PlayedBar {
  barIndex: number;
  startTick: number;
  endTick: number;
}

export interface CursorPosition {
  barIndex: number;
  x: number;
  bar: BarLayout;
}

/** The bar being played at a tick. Before the start it is the first bar, after the end the last. */
export function playedBarAt(playedBars: readonly PlayedBar[], tick: number): number {
  let low = 0;
  let high = playedBars.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((playedBars[middle]?.startTick ?? Infinity) <= tick) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** Where the cursor belongs at a tick, or undefined if the bar being played isn't drawn. */
export function cursorAt(
  layout: ScoreLayout,
  playedBars: readonly PlayedBar[],
  tick: number,
): CursorPosition | undefined {
  const playedIndex = playedBarAt(playedBars, tick);
  const played = playedBars[playedIndex];
  const bar = played && layout[played.barIndex];
  if (!bar) return undefined;

  const length = played.endTick - played.startTick;
  const offset = Math.min(Math.max(tick - played.startTick, 0), length);

  let from: Onset = { ticks: 0, x: bar.onsets[0]?.x ?? bar.left };
  let to: Onset = { ticks: length, x: endOfBar(layout, playedBars, playedIndex, bar) };
  for (const onset of bar.onsets) {
    if (onset.ticks >= length) break;
    if (onset.ticks <= offset) {
      from = onset;
    } else {
      to = onset;
      break;
    }
  }

  const share = to.ticks > from.ticks ? (offset - from.ticks) / (to.ticks - from.ticks) : 0;
  return { barIndex: played.barIndex, x: from.x + (to.x - from.x) * share, bar };
}

/** The next note if the music carries straight on to it, otherwise the bar line. */
function endOfBar(
  layout: ScoreLayout,
  playedBars: readonly PlayedBar[],
  playedIndex: number,
  bar: BarLayout,
): number {
  const nextIndex = playedBars[playedIndex + 1]?.barIndex;
  const next = nextIndex === undefined ? undefined : layout[nextIndex];
  const followsOn = nextIndex === (playedBars[playedIndex]?.barIndex ?? 0) + 1;
  if (!next || !followsOn || next.system !== bar.system) return bar.right;
  return next.onsets[0]?.x ?? next.left;
}

/**
 * The bar at a point, or undefined if there is none. Notes can be drawn well above or below the
 * staves, so a point counts for the nearest row up to half the row's height away.
 */
export function barAtPoint(layout: ScoreLayout, x: number, y: number): number | undefined {
  let nearest: { index: number; distance: number } | undefined;
  layout.forEach((bar, index) => {
    if (x < bar.left || x >= bar.right) return;
    const distance = Math.max(bar.top - y, y - bar.bottom, 0);
    if (distance > (bar.bottom - bar.top) / 2) return;
    if (!nearest || distance < nearest.distance) nearest = { index, distance };
  });
  return nearest?.index;
}

/** Sorts onsets by time, with one for each moment, and drops any that would send the cursor back. */
export function tidyOnsets(onsets: readonly Onset[]): Onset[] {
  const byTime = new Map<number, number>();
  for (const { ticks, x } of onsets) {
    byTime.set(ticks, Math.min(byTime.get(ticks) ?? Infinity, x));
  }
  const tidy: Onset[] = [];
  for (const [ticks, x] of [...byTime].sort(([a], [b]) => a - b)) {
    if (x >= (tidy.at(-1)?.x ?? -Infinity)) tidy.push({ ticks, x });
  }
  return tidy;
}
