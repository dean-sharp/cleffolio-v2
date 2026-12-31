/**
 * Runs inside the Docker image, started by `docker/image.test.ts`. It shows that the image has
 * everything thumbnails need: the programs, native packages and fonts. The app doesn't make them yet.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import * as alphaTab from '@coderline/alphatab';
import sharp, { type Sharp } from 'sharp';
import { VerovioToolkit } from 'verovio/esm';
import createVerovioModule from 'verovio/wasm';

const music = path.join(import.meta.dirname, '../../../fixtures/music');
const width = 400;

/** Fails unless the image is a page with something drawn on it: neither blank nor mostly black. */
async function checkThumbnail(image: Sharp): Promise<void> {
  const png = await image.flatten({ background: 'white' }).resize({ width }).png().toBuffer();
  const { format, width: actualWidth } = await sharp(png).metadata();
  assert.deepEqual([format, actualWidth], ['png', width]);
  const { channels } = await sharp(png).greyscale().stats();
  const ink = 1 - (channels[0]?.mean ?? 255) / 255;
  assert.ok(ink > 0.01 && ink < 0.4, `${(ink * 100).toFixed(1)}% of the thumbnail is ink`);
}

/** The width of some text divided by its height, as drawn. */
async function shapeOf(text: string, font: string): Promise<number> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="white"/><text x="200" y="200" font-family="${font}" font-size="80">${text}</text></svg>`;
  const { info } = await sharp(Buffer.from(svg)).trim().toBuffer({ resolveWithObject: true });
  return info.width / info.height;
}

void test('a PDF', async () => {
  const file = path.join(music, 'prelude-in-c.pdf');
  const page = execFileSync('pdftoppm', ['-png', '-singlefile', '-r', '100', file], {
    maxBuffer: 16 * 1024 * 1024,
  });
  await checkThumbnail(sharp(page));
});

void test('a MusicXML file', async () => {
  const toolkit = new VerovioToolkit(await createVerovioModule());
  assert.ok(toolkit.loadData(readFileSync(path.join(music, 'canon-in-d.musicxml'), 'utf8')));
  await checkThumbnail(sharp(Buffer.from(toolkit.renderToSVG(1))));
});

void test('a Guitar Pro file', async () => {
  const settings = new alphaTab.Settings();
  settings.core.engine = 'svg';
  settings.core.enableLazyLoading = false;
  const data = new Uint8Array(readFileSync(path.join(music, 'gravel-road.gp5')));
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(data, settings);

  const renderer = new alphaTab.rendering.ScoreRenderer(settings);
  renderer.width = 800;
  const parts: string[] = [];
  let height = 0;
  renderer.partialRenderFinished.on(({ x, y, renderResult }) => {
    parts.push(`<g transform="translate(${String(x)} ${String(y)})">${String(renderResult)}</g>`);
  });
  renderer.renderFinished.on(({ totalHeight }) => (height = totalHeight));
  renderer.renderScore(score, [0]);

  // In a browser, alphaTab's style sheet sets the music font.
  const { musicFontSize } = settings.display.resources.engravingSettings;
  const style = `<style>.at{font-family:Bravura;font-size:${String(musicFontSize)}px}</style>`;
  const size = `width="800" height="${String(Math.ceil(height))}"`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" ${size}>${style}${parts.join('')}</svg>`;
  await checkThumbnail(sharp(Buffer.from(svg)));
});

void test('music symbols are drawn as music, not as the box of a missing character', async () => {
  // A treble clef is much taller than it is wide. A brace is taller still.
  const clef = await shapeOf('&#xE050;', 'Bravura');
  assert.ok(clef > 0.3 && clef < 0.45, `the clef's shape is ${clef.toFixed(2)}`);
});

void test('text has a font', async () => {
  // Without one, every letter is the same box.
  // In a monospaced font, they are nearly the same.
  for (const font of ['Arial', 'Georgia', 'Times']) {
    const narrow = await shapeOf('iiiiii', font);
    const wide = await shapeOf('MMMMMM', font);
    assert.ok(wide > narrow * 2, `in ${font}, the shapes are ${String([narrow, wide])}`);
  }
});
