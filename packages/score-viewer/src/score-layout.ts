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
  /**
   * Where the notes and rests are, by the time they are played, from the start of the bar. A grace
   * note before the first beat is played before the bar starts, so its time is negative.
   */
  onsets: readonly Onset[];
  /** Whether a note is drawn where none is played, so the engines read the bar differently. */
  hasUnplayedNotes?: boolean;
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
  const offset = Math.min(tick - played.startTick, length);
  const next = nextBarOnRow(layout, playedBars, playedIndex, bar);
  const x = placeAt(stopsIn(bar, length, next), offset);
  return { barIndex: played.barIndex, x, bar };
}

/** The places the cursor passes in a bar, up to the first note of the next bar or the bar line. */
function stopsIn(bar: BarLayout, length: number, next: BarLayout | undefined): Onset[] {
  const stops = bar.onsets.filter(({ ticks }) => ticks < length);
  if (stops.length === 0) stops.push({ ticks: 0, x: bar.left });
  if (!next) return [...stops, { ticks: length, x: bar.right }];

  // A grace note can be drawn after the bar line but played before it.
  const last = stops.at(-1)?.ticks ?? 0;
  const ahead = next.onsets
    .map(({ ticks, x }) => ({ ticks: ticks + length, x }))
    .filter(({ ticks }) => ticks > last);
  return [...stops, ...(ahead.length > 0 ? ahead : [{ ticks: length, x: next.left }])];
}

/** The place at a time, moving evenly from each stop to the next. */
function placeAt(stops: readonly Onset[], ticks: number): number {
  const index = stops.findIndex((stop) => stop.ticks > ticks);
  const to = stops.at(index);
  const from = index > 0 ? stops[index - 1] : to;
  if (!from || !to) return NaN;
  const share = to.ticks > from.ticks ? (ticks - from.ticks) / (to.ticks - from.ticks) : 0;
  return from.x + (to.x - from.x) * share;
}

/** The next bar, if the music carries straight on to it on the same row. */
function nextBarOnRow(
  layout: ScoreLayout,
  playedBars: readonly PlayedBar[],
  playedIndex: number,
  bar: BarLayout,
): BarLayout | undefined {
  const nextIndex = playedBars[playedIndex + 1]?.barIndex;
  const followsOn = nextIndex === (playedBars[playedIndex]?.barIndex ?? 0) + 1;
  const next = followsOn ? layout[nextIndex] : undefined;
  return next?.system === bar.system ? next : undefined;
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

/**
 * Sorts onsets by time, with one for each moment, and drops any that would send the cursor back.
 *
 * Grace notes are only used where they fit between the others. One can sound together with a full
 * note that is drawn further on, and the cursor belongs on the full note.
 */
export function tidyOnsets(onsets: readonly Onset[], graceNotes: readonly Onset[] = []): Onset[] {
  const tidy = inOrder(onsets);
  for (const grace of inOrder(graceNotes)) {
    const after = tidy.findIndex(({ ticks }) => ticks >= grace.ticks);
    const index = after < 0 ? tidy.length : after;
    const next = tidy[index];
    if (next && (next.ticks === grace.ticks || next.x < grace.x)) continue;
    if ((tidy[index - 1]?.x ?? -Infinity) > grace.x) continue;
    tidy.splice(index, 0, grace);
  }
  return tidy;
}

function inOrder(onsets: readonly Onset[]): Onset[] {
  const byTime = new Map<number, number>();
  for (const { ticks, x } of onsets) {
    byTime.set(ticks, Math.min(byTime.get(ticks) ?? Infinity, x));
  }
  const ordered: Onset[] = [];
  for (const [ticks, x] of [...byTime].sort(([a], [b]) => a - b)) {
    if (x >= (ordered.at(-1)?.x ?? -Infinity)) ordered.push({ ticks, x });
  }
  return ordered;
}
