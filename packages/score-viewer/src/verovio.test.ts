// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { VerovioToolkit } from 'verovio/esm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ScoreLayout } from './score-layout.ts';
import { createVerovioNotation } from './verovio.ts';

const file = path.join(import.meta.dirname, '../demo/pieces/evening-walk.musicxml');
const musicXml = new Uint8Array(readFileSync(file));

const onError = vi.fn();
let resized: () => void;

beforeEach(() => {
  // jsdom doesn't lay pages out, so the tests say how wide the element is and when it changes.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe(): void {
        resized();
      }
      disconnect(): void {
        resized = () => undefined;
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function elementOfWidth(width: number): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width, configurable: true });
  return element;
}

test('draws the score, and again when the width changes', async () => {
  const notation = await createVerovioNotation(musicXml, []);
  const host = elementOfWidth(900);
  const layouts: ScoreLayout[] = [];
  await notation?.attach(host, { onLayout: (layout) => layouts.push(layout), onError });

  expect(host.querySelectorAll('svg g.measure')).toHaveLength(10);
  expect(layouts).toHaveLength(1);

  Object.defineProperty(host, 'clientWidth', { value: 400 });
  resized();
  await vi.waitFor(() => {
    expect(layouts).toHaveLength(2);
  });
  const rows = layouts.map((layout) => layout.at(-1)?.system ?? 0);
  expect(rows[1]).toBeGreaterThan(rows[0] ?? Infinity);
  notation?.destroy();
});

test('waits until the element can be seen', async () => {
  const notation = await createVerovioNotation(musicXml, []);
  const host = elementOfWidth(0);
  const onLayout = vi.fn();
  const attached = notation?.attach(host, { onLayout, onError });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(onLayout).not.toHaveBeenCalled();

  Object.defineProperty(host, 'clientWidth', { value: 400 });
  resized();
  await attached;
  expect(onLayout).toHaveBeenCalledOnce();
  notation?.destroy();
});

test('destroy ends a wait for the first drawing', async () => {
  const notation = await createVerovioNotation(musicXml, []);
  const onLayout = vi.fn();
  const attached = notation?.attach(elementOfWidth(900), { onLayout, onError });
  notation?.destroy();
  await attached;
  expect(onLayout).not.toHaveBeenCalled();
});

test('attach fails if the score can’t be drawn', async () => {
  const notation = await createVerovioNotation(musicXml, []);
  vi.spyOn(VerovioToolkit.prototype, 'renderToSVG').mockImplementation(() => {
    throw new Error('broken');
  });
  await expect(
    notation?.attach(elementOfWidth(900), { onLayout: vi.fn(), onError }),
  ).rejects.toThrow('broken');
  notation?.destroy();
});

test('reports a failure to draw again at a new width', async () => {
  const notation = await createVerovioNotation(musicXml, []);
  const host = elementOfWidth(900);
  await notation?.attach(host, { onLayout: vi.fn(), onError });
  expect(onError).not.toHaveBeenCalled();

  const error = new Error('broken');
  vi.spyOn(VerovioToolkit.prototype, 'renderToSVG').mockImplementation(() => {
    throw error;
  });
  Object.defineProperty(host, 'clientWidth', { value: 400 });
  resized();
  await vi.waitFor(() => {
    expect(onError).toHaveBeenCalledWith(error);
  });
  notation?.destroy();
});

test('reads UTF-16 files', async () => {
  const text = new TextDecoder().decode(musicXml).replace('encoding="UTF-8"', 'encoding="UTF-16"');
  const utf16 = new Uint8Array(Buffer.from(`\uFEFF${text}`, 'utf16le'));
  const notation = await createVerovioNotation(utf16, []);
  expect(notation).toBeDefined();
  notation?.destroy();
});

test('refuses a file that isn’t MusicXML', async () => {
  expect(await createVerovioNotation(new TextEncoder().encode('not music'), [])).toBeUndefined();
});
