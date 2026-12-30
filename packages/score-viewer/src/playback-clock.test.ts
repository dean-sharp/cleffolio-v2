import { beforeEach, describe, expect, test } from 'vitest';
import { PlaybackClock } from './playback-clock.ts';

/** At this tempo a millisecond is 2 ticks. */
const bpm = 125;
let clock: PlaybackClock;

function playing(tick: number, now: number): void {
  clock.report({ tick, bpm, isSeek: false }, now);
}

beforeEach(() => {
  clock = new PlaybackClock();
});

describe('at the start', () => {
  test('waits for the sound, however long that takes', () => {
    clock.setPlaying(true, 0);
    expect(clock.tickAt(400)).toBe(0);
    // Some players repeat the starting position before there is any sound.
    playing(0, 400);
    expect(clock.tickAt(450)).toBe(0);
  });

  test('moves on from the first report of sound', () => {
    clock.setPlaying(true, 0);
    playing(40, 500);
    expect(clock.tickAt(500)).toBe(40);
    expect(clock.tickAt(530)).toBe(100);
  });
});

describe('while playing', () => {
  beforeEach(() => {
    clock.setPlaying(true, 0);
    playing(100, 1000);
  });

  test('isn’t held back by a report that arrives late', () => {
    // The sound was at 200 at 1050, but the message took 20 ms.
    playing(200, 1070);
    expect(clock.tickAt(1070)).toBeCloseTo(238, 0);
  });

  test('takes a report that is ahead of the estimate', () => {
    playing(220, 1050);
    expect(clock.tickAt(1050)).toBe(220);
  });

  test('goes back if the sound is well behind', () => {
    playing(110, 1100);
    expect(clock.tickAt(1100)).toBe(110);
  });

  test('stops if the reports do', () => {
    expect(clock.tickAt(1200)).toBe(500);
    expect(clock.tickAt(5000)).toBe(500);
  });

  test('stays where it is when paused, then moves to where the sound stopped', () => {
    clock.setPlaying(false, 1050);
    expect(clock.tickAt(2000)).toBe(200);
    playing(210, 1080);
    expect(clock.tickAt(2000)).toBe(210);
  });

  test('waits for the sound again after a seek', () => {
    clock.report({ tick: 4000, bpm, isSeek: true }, 1050);
    expect(clock.tickAt(1100)).toBe(4000);
    playing(4040, 1150);
    expect(clock.tickAt(1160)).toBe(4060);
  });
});
