import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { writeOversizedPdf } from './oversized.ts';

const fixtures = path.join(import.meta.dirname, '../../fixtures');
const read = (file: string) => readFileSync(path.join(fixtures, file));

/** What a file of each type starts with. A `.gp` or `.mxl` file is a zip. */
const signatures: Record<string, string> = {
  '.gp': 'PK\x03\x04',
  '.gp5': '\x18FICHIER GUITAR PRO v5',
  '.jpg': '\xff\xd8\xff',
  '.musicxml': '<?xml',
  '.mxl': 'PK\x03\x04',
  '.pdf': '%PDF-',
  '.png': '\x89PNG\r\n',
  '.webp': 'RIFF',
};

const files = readdirSync(fixtures, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) =>
    path.relative(fixtures, path.join(entry.parentPath, entry.name)).replaceAll(path.sep, '/'),
  )
  // `pnpm fixtures:oversized` makes the second one.
  .filter((file) => !['README.md', 'broken/oversized.pdf'].includes(file));

test('the list has every file, with a source and a licence that allows redistribution', () => {
  const rows = [
    ...read('README.md')
      .toString()
      .matchAll(/^\| `(.+?)` \|(.+)\|$/gm),
  ].map(([, file, cells = '']) => ({ file, cells: cells.split('|').map((cell) => cell.trim()) }));
  expect(rows.map(({ file }) => file).sort()).toEqual([...files].sort());
  for (const { file, cells } of rows) {
    const [description, source, licence] = cells;
    expect(description, file).toBeTruthy();
    expect(source, file).toBeTruthy();
    expect(licence, file).toBe('Apache-2.0');
  }
});

test.each(files)('%s has the content its name says, unless that is what is wrong', (file) => {
  const expected = file === 'broken/png-named.pdf' ? '.png' : path.extname(file);
  const signature = signatures[expected] ?? 'no signature is listed';
  expect(read(file).toString('latin1', 0, signature.length)).toBe(signature);
});

test('no Guitar Pro 5 file claims rights that its licence gives away', () => {
  const claims = files.filter((file) => file.endsWith('.gp5') && read(file).includes('All Rights'));
  expect(claims).toEqual([]);
});

test('the scan has no text or fonts, unlike the other PDF', () => {
  expect(read('music/prelude-in-c.pdf').includes('/Font')).toBe(true);
  expect(read('music/prelude-in-c-scan.pdf').includes('/Font')).toBe(false);
});

test('truncated files have lost their end', () => {
  expect(read('broken/truncated.musicxml').includes('</score-partwise>')).toBe(false);
  expect(read('broken/truncated.pdf').includes('%%EOF')).toBe(false);
  expect(read('broken/truncated.gp').includes('PK\x05\x06')).toBe(false);
  expect(read('broken/truncated.jpg').includes(Buffer.from([0xff, 0xd9]))).toBe(false);
});

test('the zip bomb is small, and says it unpacks to over 512 MB', () => {
  const bomb = read('broken/zip-bomb.mxl');
  // The last entry in the zip's directory is the score. Its unpacked size is 24 bytes in.
  const entry = bomb.lastIndexOf('PK\x01\x02');
  expect(bomb.length).toBeLessThan(1024 * 1024);
  expect(bomb.readUInt32LE(entry + 24)).toBeGreaterThan(512 * 1024 * 1024);
});

test('an oversized PDF is exactly the size asked for, and keeps its ending', () => {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-oversized-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true });
  });
  const file = path.join(folder, 'oversized.pdf');
  writeOversizedPdf(file, 3_000_001);

  expect(statSync(file).size).toBe(3_000_001);
  expect(readFileSync(file).toString('latin1').slice(-40)).toMatch(/\nstartxref\n\d+\n%%EOF\n?$/);
  expect(() => {
    writeOversizedPdf(file, 1000);
  }).toThrow('larger');
});
