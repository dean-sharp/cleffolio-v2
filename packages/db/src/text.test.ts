import { expect, test } from 'vitest';
import { composerSortKey, foldText, nameKey } from './text.ts';

test.each([
  ['Dvořák', 'dvorak'],
  // The accent as a character of its own, as macOS writes file names.
  ['Dvor\u030Ca\u0301k', 'dvorak'],
  ['FAURÉ', 'faure'],
  ['Łódź', 'lodz'],
  ['Ørsted Æble Œuvre', 'orsted aeble oeuvre'],
  ['Strauß', 'strauss'],
  ['İstanbul', 'istanbul'],
  ['ΟΔΌΣ', 'οδοσ'],
  ['Чайковский', 'чаиковскии'],
  ['B♭ and F♯', 'b♭ and f♯'],
  // Marks that are part of the word, not accents.
  ['がくふ', 'がくふ'],
  ['संगीत', 'संगीत'],
])('%s is searched as %s', (text, folded) => {
  expect(foldText(text)).toBe(folded.normalize('NFC'));
});

test.each([
  ['J. S. Bach', 'bach\nj. s.'],
  ['Bach, J. S.', 'bach\nj. s.'],
  ['Ludwig van Beethoven', 'beethoven\nludwig van'],
  ['van Beethoven, Ludwig', 'van beethoven\nludwig'],
  ['Saint-Saëns , Camille, arr.', 'saint-saens\ncamille, arr.'],
  ['Madonna', 'madonna\n'],
  ['Bach,', 'bach\n'],
  [', Bach', 'bach\n,'],
  ['  ', null],
])('the composer "%s" sorts by surname', (composer, key) => {
  expect(composerSortKey(composer)).toBe(key);
});

test('names are the same if they differ only in case', () => {
  expect(nameKey('CAFÉ')).toBe(nameKey('cafe\u0301'));
  expect(nameKey('Café')).not.toBe(nameKey('Cafe'));
});
