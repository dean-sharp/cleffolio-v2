// @vitest-environment jsdom
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as alphaTab from '@coderline/alphatab';
import { describe, expect, test } from 'vitest';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';
import { createPerformance, readAlphaTabLayout, readScore } from './alphatab.ts';
import { type ScoreLayout, TICKS_PER_QUARTER } from './score-layout.ts';
import { type TimemapEntry, readVerovioLayout } from './verovio-layout.ts';

const verovio = await createVerovioModule();
const pieces = path.join(import.meta.dirname, '../demo/pieces');
const timing = path.join(import.meta.dirname, '../../../e2e/music');

function read(file: string): Uint8Array {
  return new Uint8Array(readFileSync(file));
}

function scoreOf(data: Uint8Array) {
  const score = readScore(data);
  if (!score) throw new Error('alphaTab could not read the score');
  return score;
}

function drawWithVerovio(data: Uint8Array): { layout: ScoreLayout; timemap: TimemapEntry[] } {
  const toolkit = new VerovioToolkit(verovio);
  toolkit.setOptions({ adjustPageHeight: true, pageHeight: 60_000, pageWidth: 2000, scale: 40 });
  expect(toolkit.loadData(new TextDecoder().decode(data))).toBeTruthy();
  const page = new DOMParser().parseFromString(toolkit.renderToSVG(1), 'image/svg+xml');
  const timemap = toolkit.renderToTimemap({
    includeMeasures: true,
    includeRests: true,
  }) as TimemapEntry[];
  const layout = readVerovioLayout(page.documentElement, timemap, (measure) => {
    const rest = measure.querySelector('g.multiRest');
    return rest ? Number((toolkit.getElementAttr(rest.id) as { num: string }).num) : 1;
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
  ...readdirSync(pieces)
    .filter((name) => name.endsWith('.musicxml'))
    .map((name) => path.join(pieces, name)),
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

test('a file that isn’t a score can’t be read', () => {
  expect(readScore(new TextEncoder().encode('not music'))).toBeUndefined();
  expect(readScore(new Uint8Array())).toBeUndefined();
});
