// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type * as AlphaTab from '@coderline/alphatab';
import { beforeEach, expect, test, vi } from 'vitest';
import { AlphaTabNotation, readScore } from './alphatab.ts';

/** alphaTab only draws in a real browser. This stands in for it, and lets a test send its events. */
const { api } = vi.hoisted(() => ({
  api: {
    fail: undefined as ((error: Error) => void) | undefined,
    finish: undefined as (() => void) | undefined,
    destroy: vi.fn(),
  },
}));

vi.mock('@coderline/alphatab', async (importActual) => ({
  ...(await importActual<typeof AlphaTab>()),
  AlphaTabApi: function () {
    return {
      error: { on: (listener: (error: Error) => void) => (api.fail = listener) },
      postRenderFinished: { on: (listener: () => void) => (api.finish = listener) },
      boundsLookup: { staffSystems: [] },
      renderScore: vi.fn(),
      destroy: api.destroy,
    };
  },
}));

const file = path.join(import.meta.dirname, '../../../e2e/music/timing.gp');
const events = { onLayout: vi.fn(), onError: vi.fn() };
let notation: AlphaTabNotation;
let attached: Promise<void>;

beforeEach(() => {
  vi.clearAllMocks();
  const score = readScore(new Uint8Array(readFileSync(file)));
  if (!score) throw new Error('The test score could not be read');
  notation = new AlphaTabNotation(score, '/font');
  attached = notation.attach(document.createElement('div'), events);
});

test('destroy ends a wait for the first drawing', async () => {
  notation.destroy();
  await attached;
  expect(api.destroy).toHaveBeenCalledOnce();
  expect(events.onLayout).not.toHaveBeenCalled();
});

test('attach fails if the score can’t be drawn', async () => {
  api.fail?.(new Error('broken'));
  await expect(attached).rejects.toThrow('broken');
  expect(events.onError).not.toHaveBeenCalled();
});

test('reports a failure to draw again later', async () => {
  api.finish?.();
  await attached;
  expect(events.onLayout).toHaveBeenCalledOnce();

  const error = new Error('broken');
  api.fail?.(error);
  expect(events.onError).toHaveBeenCalledWith(error);
});
