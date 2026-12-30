// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { type ScoreFile, type ScoreViewer, createScoreViewer } from './viewer.ts';

/**
 * How `load` ends when the score is still being drawn. This uses the real Verovio adapter. jsdom
 * gives every element a width of 0, so it waits to be seen and never finishes drawing by itself.
 */

vi.mock('./player.ts', () => ({
  Player: function () {
    return { stop: vi.fn(), destroy: vi.fn(), load: () => Promise.resolve(), tick: 0 };
  },
}));

const music = path.join(import.meta.dirname, '../../../e2e/music');
const file: ScoreFile = {
  format: 'musicxml',
  data: new Uint8Array(readFileSync(path.join(music, 'timing.musicxml'))),
};

/** Verovio takes a while to start on a busy computer. */
const STARTING = { timeout: 15_000 };
vi.setConfig({ testTimeout: 20_000 });

let viewer: ScoreViewer;
let container: HTMLElement;

beforeEach(() => {
  class Observer {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  vi.stubGlobal('ResizeObserver', Observer);
  container = document.createElement('div');
  document.body.append(container);
  viewer = createScoreViewer(container, { soundFontUrl: '/sounds', musicFontUrl: '/font' });
});

afterEach(() => {
  viewer.destroy();
  container.remove();
  vi.unstubAllGlobals();
});

/** Starts a load, and waits until the score is being drawn. */
async function startDrawing(): Promise<{ result: Promise<unknown> }> {
  const result = viewer.load(file);
  await vi.waitFor(() => {
    // The surface holds the cursor's two elements, and then the notation in front of them.
    expect(container.firstElementChild?.children).toHaveLength(3);
  }, STARTING);
  return { result };
}

test('a load replaced while drawing ends without an error', async () => {
  const first = await startDrawing();
  void viewer.load(file);
  expect(await first.result).toBeUndefined();
});

test('a viewer destroyed while drawing ends the load', async () => {
  const { result } = await startDrawing();
  viewer.destroy();
  expect(await result).toBeUndefined();
});
