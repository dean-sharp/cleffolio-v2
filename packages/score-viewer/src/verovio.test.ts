// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ScoreLayout } from './score-layout.ts';
import { createVerovioNotation } from './verovio.ts';

const file = path.join(import.meta.dirname, '../demo/pieces/evening-walk.musicxml');
const musicXml = new Uint8Array(readFileSync(file));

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
});

function elementOfWidth(width: number): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { value: width, configurable: true });
  return element;
}

test('draws the score, and again when the width changes', async () => {
  const notation = await createVerovioNotation(musicXml);
  const host = elementOfWidth(900);
  const layouts: ScoreLayout[] = [];
  await notation?.attach(host, (layout) => layouts.push(layout));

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
  const notation = await createVerovioNotation(musicXml);
  const host = elementOfWidth(0);
  const onLayout = vi.fn();
  const attached = notation?.attach(host, onLayout);
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(onLayout).not.toHaveBeenCalled();

  Object.defineProperty(host, 'clientWidth', { value: 400 });
  resized();
  await attached;
  expect(onLayout).toHaveBeenCalledOnce();
  notation?.destroy();
});

test('reads UTF-16 files', async () => {
  const text = new TextDecoder().decode(musicXml).replace('encoding="UTF-8"', 'encoding="UTF-16"');
  const utf16 = new Uint8Array(Buffer.from(`\uFEFF${text}`, 'utf16le'));
  const notation = await createVerovioNotation(utf16);
  expect(notation).toBeDefined();
  notation?.destroy();
});

test('refuses a file that isn’t MusicXML', async () => {
  expect(await createVerovioNotation(new TextEncoder().encode('not music'))).toBeUndefined();
});
