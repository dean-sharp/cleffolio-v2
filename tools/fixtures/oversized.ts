import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import path from 'node:path';

const fixtures = path.join(import.meta.dirname, '../../fixtures');
const MEGABYTE = 1024 * 1024;

/**
 * Writes a PDF of exactly this size. It still opens, so its size is the only reason to refuse it. The
 * padding is comments, followed by a copy of the PDF's own ending, which readers look for at the end
 * of the file.
 */
export function writeOversizedPdf(target: string, bytes: number): void {
  const pdf = readFileSync(path.join(fixtures, 'music/prelude-in-c.pdf'));
  const ending = pdf.subarray(pdf.lastIndexOf('startxref'));
  const padding = bytes - pdf.length - ending.length;
  if (padding < 2) throw new Error('The size must be larger than the PDF it is made from');

  const line = `%${' '.repeat(1022)}\n`;
  const block = Buffer.from(line.repeat(1024));
  const file = openSync(target, 'w');
  try {
    writeSync(file, pdf);
    for (let left = padding; left > 0; left -= block.length) {
      // The last block is cut to fit, and has to end its line.
      const part = Buffer.from(block.subarray(0, left));
      part[part.length - 1] = 0x0a;
      writeSync(file, part);
    }
    writeSync(file, ending);
  } finally {
    closeSync(file);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const megabytes = Number(process.argv[2] ?? 200);
  if (Number.isInteger(megabytes) && megabytes > 0) {
    writeOversizedPdf(path.join(fixtures, 'broken/oversized.pdf'), megabytes * MEGABYTE);
    console.log(`Wrote fixtures/broken/oversized.pdf (${String(megabytes)} MB).`);
  } else {
    console.error('Give the size as a whole number of megabytes: pnpm fixtures:oversized 200');
    process.exitCode = 1;
  }
}
