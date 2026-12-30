import { describe, expect, test } from 'vitest';
import {
  type BarLayout,
  type PlayedBar,
  barAtPoint,
  cursorAt,
  playedBarAt,
  tidyOnsets,
} from './score-layout.ts';

function bar(system: number, left: number, onsets: [number, number][]): BarLayout {
  const top = system * 200;
  return {
    system,
    left,
    right: left + 100,
    top,
    bottom: top + 40,
    onsets: onsets.map(([ticks, x]) => ({ ticks, x })),
  };
}

// A one-beat pickup, then two bars of four beats. The last one is on the next row.
const layout = [
  bar(0, 0, [[0, 20]]),
  bar(0, 100, [
    [0, 110],
    [1920, 160],
  ]),
  bar(1, 0, [[0, 30]]),
];
// Bar 1 is played twice.
const played: PlayedBar[] = [
  { barIndex: 0, startTick: 0, endTick: 960 },
  { barIndex: 1, startTick: 960, endTick: 4800 },
  { barIndex: 1, startTick: 4800, endTick: 8640 },
  { barIndex: 2, startTick: 8640, endTick: 12480 },
];

function xAt(tick: number): number | undefined {
  return cursorAt(layout, played, tick)?.x;
}

describe('cursorAt', () => {
  test('is on each note as it is played', () => {
    expect(xAt(0)).toBe(20);
    expect(xAt(960)).toBe(110);
    expect(xAt(960 + 1920)).toBe(160);
  });

  test('moves evenly between notes, and across a bar line', () => {
    expect(xAt(960 + 960)).toBe(135);
    expect(xAt(480)).toBe(65);
  });

  test('goes to the bar line before a repeat, then back to the first note', () => {
    expect(xAt(4799)).toBeCloseTo(200, 0);
    expect(xAt(4800)).toBe(110);
  });

  test('goes to the bar line at the end of a row', () => {
    expect(xAt(8639)).toBeCloseTo(200, 0);
    expect(cursorAt(layout, played, 8640)?.bar.system).toBe(1);
  });

  test('stays in the score before the start and after the end', () => {
    expect(xAt(-100)).toBe(20);
    expect(xAt(99_999)).toBe(100);
  });

  test('starts at the bar line in a bar without notes', () => {
    expect(cursorAt([bar(0, 50, [])], [{ barIndex: 0, startTick: 0, endTick: 960 }], 0)?.x).toBe(
      50,
    );
  });

  test('is nowhere without a layout', () => {
    expect(cursorAt([], played, 0)).toBeUndefined();
    expect(cursorAt([], [], 0)).toBeUndefined();
  });
});

describe('cursorAt with grace notes', () => {
  // Bar 1 starts with a grace note that is played before the bar line, bar 0 with one before the start.
  const graced = [
    bar(0, 0, [
      [-120, 10],
      [0, 20],
    ]),
    bar(0, 100, [
      [-120, 110],
      [0, 120],
    ]),
  ];
  const straightOn: PlayedBar[] = [
    { barIndex: 0, startTick: 0, endTick: 960 },
    { barIndex: 1, startTick: 960, endTick: 1920 },
  ];
  const at = (tick: number) => cursorAt(graced, straightOn, tick)?.x;

  test('is on one that is drawn after the bar line but played before it', () => {
    expect(at(840)).toBe(110);
    expect(at(900)).toBe(115);
    expect(at(960)).toBe(120);
  });

  test('is on one that is played before the start', () => {
    expect([-500, -120, -60, 0].map(at)).toEqual([10, 10, 15, 20]);
  });
});

test('playedBarAt finds the time through as well as the bar', () => {
  expect([0, 959, 960, 4799, 4800, 99_999].map((tick) => playedBarAt(played, tick))).toEqual([
    0, 0, 1, 1, 2, 3,
  ]);
});

describe('barAtPoint', () => {
  test('finds the bar under a point', () => {
    expect(barAtPoint(layout, 50, 20)).toBe(0);
    expect(barAtPoint(layout, 150, 20)).toBe(1);
    expect(barAtPoint(layout, 50, 220)).toBe(2);
  });

  test('counts notes just above or below the staves', () => {
    expect(barAtPoint(layout, 50, 55)).toBe(0);
    expect(barAtPoint(layout, 50, 185)).toBe(2);
  });

  test('finds nothing between rows or beside the music', () => {
    expect(barAtPoint(layout, 50, 120)).toBeUndefined();
    expect(barAtPoint(layout, 250, 20)).toBeUndefined();
  });
});

test('tidyOnsets sorts, keeps the leftmost of each moment, and never goes back', () => {
  expect(
    tidyOnsets([
      { ticks: 960, x: 50 },
      { ticks: 0, x: 12 },
      { ticks: 0, x: 10 },
      { ticks: 480, x: 60 },
    ]),
  ).toEqual([
    { ticks: 0, x: 10 },
    { ticks: 480, x: 60 },
  ]);
});

test('tidyOnsets uses grace notes only where they fit between the others', () => {
  const notes = [
    { ticks: 0, x: 20 },
    { ticks: 960, x: 60 },
  ];
  const fits = { ticks: 840, x: 50 };
  expect(tidyOnsets(notes, [fits])).toEqual([notes[0], fits, notes[1]]);
  expect(tidyOnsets(notes, [{ ticks: -120, x: 10 }])).toHaveLength(3);
  // Played with a full note, or drawn on the wrong side of one.
  expect(tidyOnsets(notes, [{ ticks: 960, x: 50 }])).toEqual(notes);
  expect(tidyOnsets(notes, [{ ticks: 840, x: 70 }])).toEqual(notes);
  expect(tidyOnsets(notes, [{ ticks: 1000, x: 50 }])).toEqual(notes);
});
