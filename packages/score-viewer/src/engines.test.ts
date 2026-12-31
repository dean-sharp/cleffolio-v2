// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, test } from 'vitest';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { createPerformance, readAlphaTabLayout, readNoteTimes, readScore } from './alphatab.ts';
import { type ScoreLayout, TICKS_PER_QUARTER, cursorAt } from './score-layout.ts';
import { addTupletMarkers } from './tuplet-markers.ts';
import { readGraceIds } from './verovio.ts';
import { type TimemapEntry, readVerovioLayout } from './verovio-layout.ts';

const verovio = await createVerovioModule();
const pieces = path.join(import.meta.dirname, '../demo/pieces');
const timing = path.join(import.meta.dirname, '../../../e2e/music');
const fixtures = path.join(import.meta.dirname, '../../../fixtures/music');

function read(file: string): Uint8Array {
  return new Uint8Array(readFileSync(file));
}

function scoreOf(data: Uint8Array) {
  const score = readScore(data);
  if (!score) throw new Error('alphaTab could not read the score');
  return score;
}

function drawWithVerovio(
  data: Uint8Array,
  prepare = addTupletMarkers,
): { layout: ScoreLayout; timemap: TimemapEntry[] } {
  const toolkit = new VerovioToolkit(verovio);
  toolkit.setOptions({ adjustPageHeight: true, pageHeight: 60_000, pageWidth: 2000, scale: 40 });
  expect(toolkit.loadData(prepare(new TextDecoder().decode(data)))).toBeTruthy();
  const page = new DOMParser().parseFromString(toolkit.renderToSVG(1), 'image/svg+xml');
  const timemap = toolkit.renderToTimemap({
    includeMeasures: true,
    includeRests: true,
  }) as TimemapEntry[];
  const layout = readVerovioLayout(page.documentElement, timemap, {
    barsIn: (measure) => {
      const rest = measure.querySelector('g.multiRest');
      return rest ? Number((toolkit.getElementAttr(rest.id) as { num: string }).num) : 1;
    },
    graceIds: readGraceIds(toolkit.getMEI()),
    noteTimes: readNoteTimes(scoreOf(data)),
  });
  return { layout, timemap };
}

function drawWithAlphaTab(data: Uint8Array): ScoreLayout {
  const score = scoreOf(data);
  const settings = new alphaTab.Settings();
  settings.core.engine = 'svg';
  const renderer = new alphaTab.rendering.ScoreRenderer(settings);
  renderer.width = 800;
  renderer.renderScore(
    score,
    score.tracks.map((track) => track.index),
  );
  if (!renderer.boundsLookup) throw new Error('alphaTab did not draw the score');
  return readAlphaTabLayout(renderer.boundsLookup);
}

function expectReadable(layout: ScoreLayout, barCount: number): void {
  expect(layout).toHaveLength(barCount);
  for (const bar of layout) {
    expect(bar.system).toBeGreaterThanOrEqual(0);
    expect(bar.right).toBeGreaterThan(bar.left);
    expect(bar.bottom).toBeGreaterThan(bar.top);
    expect(bar.onsets[0]?.ticks).toBe(0);
    for (const { x } of bar.onsets) {
      expect(x).toBeGreaterThan(bar.left);
      expect(x).toBeLessThan(bar.right);
    }
  }
}

const musicXml = [
  ...[pieces, fixtures].flatMap((folder) =>
    readdirSync(folder)
      // alphaTab draws tabs, below.
      .filter((name) => name.endsWith('.musicxml') && !name.endsWith('-tab.musicxml'))
      .map((name) => path.join(folder, name)),
  ),
  path.join(timing, 'timing.musicxml'),
];

describe.each(musicXml.map((file) => ({ name: path.basename(file), file })))(
  '$name',
  ({ file }) => {
    test('both engines start every bar at the same time, with repeats', () => {
      const { timemap } = drawWithVerovio(read(file));
      const drawn = timemap
        .filter((entry) => entry.measureOn)
        .map((entry) => Math.round(entry.qstamp * TICKS_PER_QUARTER));
      const { playedBars } = createPerformance(scoreOf(read(file)));
      expect(playedBars.map((bar) => bar.startTick)).toEqual(drawn);
    });

    test('Verovio’s drawing gives a place for every bar and note', () => {
      expectReadable(drawWithVerovio(read(file)).layout, scoreOf(read(file)).masterBars.length);
    });
  },
);

test('the pickup and the repeat are played in order', () => {
  for (const name of ['timing.musicxml', 'timing.gp']) {
    const { playedBars } = createPerformance(scoreOf(read(path.join(timing, name))));
    expect(playedBars.map((bar) => bar.barIndex)).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
    expect(playedBars[1]?.startTick).toBe(TICKS_PER_QUARTER);
  }
});

test('alphaTab’s drawing gives a place for every bar and beat', () => {
  const data = read(path.join(pieces, 'ode-to-joy.gp'));
  const layout = drawWithAlphaTab(data);
  expectReadable(layout, scoreOf(data).masterBars.length);
  expect(layout[0]?.onsets.map((onset) => onset.ticks)).toEqual([0, 960, 1920, 2880]);
});

test.each([
  { name: 'gravel-road.gp5', instruments: 2, bars: 8 },
  { name: 'kitchen-table-blues.gp', instruments: 2, bars: 12 },
  { name: 'harbour-lights-tab.musicxml', instruments: 1, bars: 8 },
])('alphaTab draws every bar of the tab $name', ({ name, instruments, bars }) => {
  const data = read(path.join(fixtures, name));
  const { tracks } = scoreOf(data);
  expect(tracks).toHaveLength(instruments);
  expect(tracks.every((track) => track.staves[0]?.showTablature)).toBe(true);
  expectReadable(drawWithAlphaTab(data), bars);
});

test('several bars of rest drawn as one still count as several', () => {
  const note = '<pitch><step>C</step><octave>5</octave></pitch>';
  const measure = (number: number, content: string, attributes = '') =>
    `<measure number="${String(number)}">${attributes}<note>${content}<duration>4</duration><voice>1</voice><type>whole</type></note></measure>`;
  const rest = '<rest measure="yes"/>';
  const xml = `<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">
    ${measure(1, note, '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>')}
    ${measure(2, rest, '<attributes><measure-style><multiple-rest>3</multiple-rest></measure-style></attributes>')}
    ${measure(3, rest)}${measure(4, rest)}${measure(5, note)}
  </part></score-partwise>`;
  const data = new TextEncoder().encode(xml);
  const { layout } = drawWithVerovio(data);

  expect(layout).toHaveLength(scoreOf(data).masterBars.length);
  expect(layout[1]?.right).toBeCloseTo(layout[2]?.left ?? NaN);
  expect(layout[3]?.right).toBeCloseTo(layout[4]?.left ?? NaN);
});

describe.each([
  ['Verovio', (data: Uint8Array) => drawWithVerovio(data).layout],
  ['alphaTab', drawWithAlphaTab],
])('with %s, around grace notes', (_engine, draw) => {
  const note = (step: string, type: string, extra: string, voice = 1) =>
    `<note>${extra.replace(/<duration.*/, '')}<pitch><step>${step}</step><octave>5</octave></pitch>${/<duration.*/.exec(extra)?.[0] ?? ''}<voice>${String(voice)}</voice><type>${type}</type></note>`;
  const quarters = (steps: string, voice?: number) =>
    Array.from(steps, (step) => note(step, 'quarter', '<duration>1</duration>', voice)).join('');
  const scoreWith = (...bars: string[]) =>
    new TextEncoder()
      .encode(`<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">
      ${bars
        .map(
          (content, index) =>
            `<measure number="${String(index + 1)}">${index === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${content}</measure>`,
        )
        .join('')}
    </part></score-partwise>`);

  /** The places the cursor is at when each note is played, in the order they are played. */
  const places = (data: Uint8Array) => {
    const layout = draw(data);
    const performance = createPerformance(scoreOf(data));
    const played = performance.midi.events
      .filter((event) => event instanceof alphaTab.midi.NoteOnEvent)
      .map((event) => event.tick - performance.tickShift);
    const x = (tick: number) => cursorAt(layout, performance.playedBars, tick)?.x ?? NaN;
    return { layout, played, x };
  };

  test.each([
    ['slashed', '<grace slash="yes"/>', [840, 960], [3720, 3840]],
    ['plain', '<grace/>', [960, 1080], [3840, 3960]],
  ])('a %s one and its note each get their own place', (_name, grace, inBar, nextBar) => {
    const graced = note('B', 'eighth', grace);
    const data = scoreWith(
      quarters('C') + graced + quarters('EGD'),
      graced + quarters('CEGD'),
      quarters('CEGD'),
    );
    const { layout, played, x } = places(data);
    for (const [bar, times] of [inBar, nextBar].entries()) {
      const [graceTick = NaN, noteTick = NaN] = times;
      expect(played).toContain(graceTick);
      expect(played).toContain(noteTick);
      const start = bar * 3840;
      const onsets = layout[bar]?.onsets ?? [];
      const drawn = (tick: number) => onsets.find(({ ticks }) => ticks === tick - start)?.x;
      expect(x(graceTick)).toBe(drawn(graceTick));
      expect(x(noteTick)).toBe(drawn(noteTick));
      expect(x(noteTick)).toBeGreaterThan(x(graceTick) + 3);
    }
  });

  test('a run of them moves the cursor along', () => {
    const run = note('A', '16th', '<grace/>') + note('B', '16th', '<grace/>');
    const { played, x } = places(scoreWith(quarters('C') + run + quarters('EGD')));
    expect(played.slice(1, 4)).toEqual([960, 1020, 1080]);
    expect(x(1020)).toBeGreaterThan(x(960) + 3);
    expect(x(1080)).toBeGreaterThan(x(1020) + 3);
  });

  test('ones that end a bar get a place too', () => {
    const run = note('A', '16th', '<grace/>') + note('B', '16th', '<grace/>');
    const { played, x } = places(scoreWith(quarters('CEGD') + run, quarters('CEGD')));
    const [lastNote = NaN, first = NaN, second = NaN, nextBar = NaN] = played.slice(3, 7);
    expect(nextBar).toBe(3840);
    const drawn = draw(scoreWith(quarters('CEGD') + run, quarters('CEGD')))[0]?.onsets ?? [];
    expect(drawn.map(({ ticks }) => ticks)).toEqual([0, 960, 1920, lastNote, first, second]);
    expect(x(first)).toBeGreaterThan(x(lastNote) + 3);
    expect(x(second)).toBeGreaterThan(x(first) + 3);
  });

  test('ones before a rest don’t get the score refused', () => {
    const rest = '<note><rest/><duration>1</duration><voice>1</voice><type>quarter</type></note>';
    const graced = note('B', 'eighth', '<grace/>') + rest;
    const layout = draw(scoreWith(quarters('C') + graced + quarters('GD')));
    expect(layout[0]?.hasUnplayedNotes ?? false).toBe(false);
    expect(layout[0]?.onsets.map(({ ticks }) => ticks)).toEqual(
      expect.arrayContaining([0, 1920, 2880]),
    );
  });

  test('a note in another voice at the same moment comes first', () => {
    const { x } = places(
      scoreWith(
        `${quarters('C')}${note('B', 'eighth', '<grace/>')}${quarters('EGD')}<backup><duration>4</duration></backup>${quarters('CCCC', 2)}`,
      ),
    );
    // It is played on the beat, and the note after the grace note a little later, at the same place.
    expect(x(1080)).toBeCloseTo(x(960), 0);
  });
});

describe('triplets without tuplet markers', () => {
  const file = path.join(pieces, 'moonlight-opening.musicxml');
  const marked = read(file);
  const unmarked = new TextEncoder().encode(
    new TextDecoder().decode(marked).replaceAll(/<tuplet [^>]*>/g, ''),
  );

  test('are drawn in the same places as with them', () => {
    expect(new TextDecoder().decode(unmarked)).not.toContain('<tuplet');
    const { layout } = drawWithVerovio(unmarked);
    expect(layout.some((bar) => bar.hasUnplayedNotes)).toBe(false);
    const ticks = (bars: ScoreLayout) => bars.map((bar) => bar.onsets.map((onset) => onset.ticks));
    expect(ticks(layout)).toEqual(ticks(drawWithVerovio(marked).layout));
  });

  test('would be noticed if Verovio still read them differently', () => {
    const { layout } = drawWithVerovio(unmarked, (xml) => xml);
    expect(layout).toHaveLength(scoreOf(unmarked).masterBars.length);
    expect(layout.some((bar) => bar.hasUnplayedNotes)).toBe(true);
  });
});

test('a file that isn’t a score can’t be read', () => {
  expect(readScore(new TextEncoder().encode('not music'))).toBeUndefined();
  expect(readScore(new Uint8Array())).toBeUndefined();
});
