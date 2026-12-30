// @vitest-environment jsdom
import { expect, test } from 'vitest';
import { markingsById, wrapMarking } from './wrap-text.ts';

const MEI = 'http://www.music-encoding.org/ns/mei';

/** Wraps at a number of characters, and shows each break as a slash. */
function wrap(content: string, maxWidth: number): string {
  const mei = new DOMParser().parseFromString(
    `<mei xmlns="${MEI}"><tempo xml:id="t1">${content}</tempo></mei>`,
    'application/xml',
  );
  const tempo = markingsById(mei).get('t1');
  if (!tempo) throw new Error('The tempo was not found');
  wrapMarking(tempo, maxWidth, (text) => text.length);
  for (const lineBreak of tempo.querySelectorAll('lb')) lineBreak.replaceWith('/');
  return tempo.textContent;
}

test('short text stays on one line', () => {
  expect(wrap('Adagio sostenuto', 16)).toBe('Adagio sostenuto');
});

test('breaks between words, as late as it can', () => {
  expect(wrap('one two three four', 8)).toBe('one two/three/four');
});

test('never splits a word', () => {
  expect(wrap('delicatissimamente e senza', 7)).toBe('delicatissimamente/e senza');
});

test('keeps the metronome mark in one piece', () => {
  const mark = '<rend glyph.auth="smufl">N</rend> = 54';
  expect(wrap(`<rend fontweight="bold">Adagio sostenuto</rend> ${mark}`, 18)).toBe(
    'Adagio sostenuto /N = 54',
  );
  expect(wrap(`<rend fontweight="bold">Adagio</rend> ${mark}`, 18)).toBe('Adagio N = 54');
});

test('measures bold and italic text as such', () => {
  const mei = new DOMParser().parseFromString(
    `<mei xmlns="${MEI}"><dir xml:id="d1"><rend fontweight="bold">a</rend> <rend fontstyle="italic">b</rend></dir></mei>`,
    'application/xml',
  );
  const styles: string[] = [];
  const dir = markingsById(mei).get('d1');
  if (!dir) throw new Error('The direction was not found');
  wrapMarking(dir, 99, (text, { bold, italic }) => {
    if (text !== ' ') styles.push(`${text} ${String(bold)} ${String(italic)}`);
    return 1;
  });
  expect(styles).toEqual(['a true false', 'b false true']);
});
