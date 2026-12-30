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

/**
 * Reads where Verovio drew each bar and note. It uses the coordinates in the SVG, so it works
 * before the score is on the page.
 *
 * @param barsIn How many bars a measure stands for. Verovio draws several bars of rest as one.
 */
export function readVerovioLayout(
  svg: Element,
  timemap: readonly TimemapEntry[],
  barsIn: (measure: Element) => number,
): ScoreLayout {
  const { scale, marginX, marginY } = pageOf(svg);
  const onsetsByMeasure = readOnsets(timemap);
  const systems = [...svg.querySelectorAll('g.system')];

  return [...svg.querySelectorAll('g.measure')].flatMap((measure) => {
    const staves = [...measure.querySelectorAll('g.staff')].flatMap(readStaff);
    if (staves.length === 0) return [];
    const box = {
      left: Math.min(...staves.map((staff) => staff.left)),
      right: Math.max(...staves.map((staff) => staff.right)),
      top: Math.min(...staves.map((staff) => staff.top)),
      bottom: Math.max(...staves.map((staff) => staff.bottom)),
    };
    const staffSpace = ((staves[0]?.bottom ?? 0) - (staves[0]?.top ?? 0)) / 4;

    const xById = new Map<string, number>();
    for (const element of measure.querySelectorAll('g.note, g.rest')) {
      const x = firstGlyphX(element);
      if (x !== undefined) xById.set(element.id, x + HALF_NOTE_HEAD * staffSpace);
    }
    const onsets = (onsetsByMeasure.get(measure.id) ?? []).flatMap(({ id, ticks }): Onset[] => {
      const x = xById.get(id);
      return x === undefined ? [] : [{ ticks, x: (x + marginX) * scale }];
    });

    const bar: BarLayout = {
      system: systems.findIndex((system) => system.contains(measure)),
      left: (box.left + marginX) * scale,
      right: (box.right + marginX) * scale,
      top: (box.top + marginY) * scale,
      bottom: (box.bottom + marginY) * scale,
      onsets: tidyOnsets(onsets),
    };
    return splitBar(bar, barsIn(measure));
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

/** The notes and rests that start in each measure, the first time it is played. */
function readOnsets(
  timemap: readonly TimemapEntry[],
): Map<string, { id: string; ticks: number }[]> {
  const byMeasure = new Map<string, { id: string; ticks: number }[]>();
  let current: { id: string; ticks: number }[] = [];
  let measureStart = 0;
  for (const entry of timemap) {
    if (entry.measureOn) {
      current = [];
      measureStart = entry.qstamp;
      if (!REPEATED.test(entry.measureOn)) byMeasure.set(entry.measureOn, current);
    }
    const ticks = Math.round((entry.qstamp - measureStart) * TICKS_PER_QUARTER);
    for (const id of [...(entry.on ?? []), ...(entry.restsOn ?? [])]) current.push({ id, ticks });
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
