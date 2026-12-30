import type { BarTimes } from './note-times.ts';
import {
  type BarLayout,
  type Onset,
  type ScoreLayout,
  TICKS_PER_QUARTER,
  tidyOnsets,
} from './score-layout.ts';

/** The part of Verovio's timemap this package uses. Times are in quarter notes. */
export interface TimemapEntry {
  qstamp: number;
  measureOn?: string;
  on?: string[];
  restsOn?: string[];
}

/** Half the width of a note head, in staff spaces. */
const HALF_NOTE_HEAD = 0.59;
/** Verovio adds this to the IDs of a repeated passage, which is drawn only once. */
const REPEATED = /-rend\d+$/;

interface Staff {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** What the drawing alone doesn't say. */
export interface ScoreDetails {
  /** How many bars a measure stands for. Verovio draws several bars of rest as one. */
  barsIn(measure: Element): number;
  /** The IDs of the grace notes, and of the chords of them. */
  graceIds: ReadonlySet<string>;
  /** When the notes of each written bar are played. */
  noteTimes: readonly BarTimes[];
}

/**
 * Reads where Verovio drew each bar and note. It uses the coordinates in the SVG, so it works
 * before the score is on the page.
 */
export function readVerovioLayout(
  svg: Element,
  timemap: readonly TimemapEntry[],
  details: ScoreDetails,
): ScoreLayout {
  const { scale, marginX, marginY } = pageOf(svg);
  const startsByMeasure = readStarts(timemap);
  let barIndex = 0;
  const systems = [...svg.querySelectorAll('g.system')];

  return [...svg.querySelectorAll('g.measure')].flatMap((measure) => {
    const bars = details.barsIn(measure);
    const times = details.noteTimes[barIndex];
    barIndex += bars;
    const staves = [...measure.querySelectorAll('g.staff')].flatMap(readStaff);
    if (staves.length === 0) return [];
    const box = {
      left: Math.min(...staves.map((staff) => staff.left)),
      right: Math.max(...staves.map((staff) => staff.right)),
      top: Math.min(...staves.map((staff) => staff.top)),
      bottom: Math.max(...staves.map((staff) => staff.bottom)),
    };
    const staffSpace = ((staves[0]?.bottom ?? 0) - (staves[0]?.top ?? 0)) / 4;

    const xOf = (element: Element): number | undefined => {
      const chordNotes = [...element.querySelectorAll('g.note')];
      const xs = (chordNotes.length > 0 ? chordNotes : [element])
        .map(firstGlyphX)
        .filter((x) => x !== undefined);
      if (xs.length === 0) return undefined;
      return (Math.min(...xs) + HALF_NOTE_HEAD * staffSpace + marginX) * scale;
    };
    const notes: Onset[] = [];
    const graceNotes: Onset[] = [];
    const addGraces = (graces: Element[], played: readonly number[] = []) => {
      played.forEach((ticks, index) => {
        const x = graces[index] && xOf(graces[index]);
        if (x !== undefined) graceNotes.push({ ticks, x });
      });
    };
    const starts = startsByMeasure.get(measure.id) ?? new Map<string, number>();
    const { beats, endings } = readBeats(measure, starts, details.graceIds);
    let hasUnplayedNotes = false;
    for (const { element, graces, starts: possible } of beats) {
      const x = xOf(element);
      const written =
        possible.find((start) => times?.gracesAt(start, graces.length)) ??
        possible.find((start) => times?.playedAt(start).length) ??
        possible[0];
      if (x === undefined || written === undefined) continue;
      const played = times ? times.playedAt(written) : [written];
      if (played.length === 0 && !element.matches('g.rest')) hasUnplayedNotes = true;
      for (const ticks of played) notes.push({ ticks, x });
      addGraces(graces, times?.gracesAt(written, graces.length));
    }
    for (const graces of endings) addGraces(graces, times?.endingOf(graces.length));

    const bar: BarLayout = {
      system: systems.findIndex((system) => system.contains(measure)),
      left: (box.left + marginX) * scale,
      right: (box.right + marginX) * scale,
      top: (box.top + marginY) * scale,
      bottom: (box.bottom + marginY) * scale,
      onsets: tidyOnsets(notes, graceNotes),
      hasUnplayedNotes,
    };
    return splitBar(bar, bars);
  });
}

/** Shares the space of a drawn measure between the bars it stands for. */
function splitBar(bar: BarLayout, count: number): BarLayout[] {
  if (count <= 1) return [bar];
  const width = (bar.right - bar.left) / count;
  return Array.from({ length: count }, (_, index) => ({
    ...bar,
    left: bar.left + width * index,
    right: bar.left + width * (index + 1),
    onsets: [],
  }));
}

function pageOf(svg: Element): { scale: number; marginX: number; marginY: number } {
  const viewBox = svg.querySelector('svg.definition-scale')?.getAttribute('viewBox');
  const pageWidth = Number(viewBox?.split(' ')[2]);
  const margin = translationOf(svg.querySelector('g.page-margin'));
  if (!pageWidth || !margin) throw new Error('The SVG is not a page drawn by Verovio');
  const scale = Number.parseFloat(svg.getAttribute('width') ?? '') / pageWidth;
  return { scale, marginX: margin.x, marginY: margin.y };
}

interface Beat {
  /** A note, chord or rest. */
  element: Element;
  /** The grace notes before it. */
  graces: Element[];
  /**
   * Where it is written, in ticks from the start of the measure. Verovio gives grace notes their
   * time either before the beat or from it, so with grace notes there are two possible answers.
   */
  starts: number[];
}

/** The notes, chords and rests in a measure, and any grace notes that end a voice. */
function readBeats(
  measure: Element,
  starts: ReadonlyMap<string, number>,
  graceIds: ReadonlySet<string>,
): { beats: Beat[]; endings: Element[][] } {
  const startOf = (element: Element): number | undefined =>
    [element, ...element.querySelectorAll('g.note')]
      .map(({ id }) => starts.get(id))
      .find((start) => start !== undefined);

  const beats: Beat[] = [];
  const endings: Element[][] = [];
  for (const layer of measure.querySelectorAll('g.layer')) {
    let graces: Element[] = [];
    /** Grace notes before a rest, which delay the next note instead. */
    let delaying: Element[] = [];
    for (const element of layer.querySelectorAll('g.chord, g.note, g.rest, g.space')) {
      if (element.parentElement?.closest('g.chord')) continue;
      if (graceIds.has(element.id)) {
        graces.push(element);
        continue;
      }
      const isRest = element.matches('g.rest');
      const possible = [...(isRest ? [] : delaying), element, ...graces.slice(0, 1)].map(startOf);
      if (!isRest) delaying = [];
      else if (graces.length > 0) delaying = graces.slice(0, 1);
      beats.push({ element, graces, starts: possible.filter((start) => start !== undefined) });
      graces = [];
    }
    if (graces.length > 0) endings.push(graces);
  }
  return { beats, endings };
}

/** When Verovio starts each note and rest of a measure, the first time it is played. */
function readStarts(timemap: readonly TimemapEntry[]): Map<string, Map<string, number>> {
  const byMeasure = new Map<string, Map<string, number>>();
  let current = new Map<string, number>();
  let measureStart = 0;
  for (const entry of timemap) {
    if (entry.measureOn) {
      current = new Map();
      measureStart = entry.qstamp;
      if (!REPEATED.test(entry.measureOn)) byMeasure.set(entry.measureOn, current);
    }
    const ticks = Math.round((entry.qstamp - measureStart) * TICKS_PER_QUARTER);
    for (const id of [...(entry.on ?? []), ...(entry.restsOn ?? [])]) current.set(id, ticks);
  }
  return byMeasure;
}

/** Staff lines are the staff's own paths, each written as `M<x> <y> L<x> <y>`. */
function readStaff(staff: Element): Staff[] {
  const lines = [...staff.children].flatMap((child) => {
    const line = /^M\s*(\S+) (\S+) L\s*(\S+) (\S+)$/.exec(child.getAttribute('d') ?? '');
    return line ? [{ left: Number(line[1]), right: Number(line[3]), y: Number(line[2]) }] : [];
  });
  if (lines.length === 0) return [];
  return [
    {
      left: Math.min(...lines.map((line) => line.left)),
      right: Math.max(...lines.map((line) => line.right)),
      top: Math.min(...lines.map((line) => line.y)),
      bottom: Math.max(...lines.map((line) => line.y)),
    },
  ];
}

function firstGlyphX(element: Element): number | undefined {
  return translationOf(element.querySelector('use'))?.x;
}

function translationOf(element: Element | null): { x: number; y: number } | undefined {
  const match = /translate\(([-\d.]+),\s*([-\d.]+)\)/.exec(
    element?.getAttribute('transform') ?? '',
  );
  return match ? { x: Number(match[1]), y: Number(match[2]) } : undefined;
}
