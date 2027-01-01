import { expect, test } from 'vitest';
import { checkPassword, password, passwordRequirements } from './password.ts';

const messages = (text: string) =>
  password.safeParse(text).error?.issues.map(({ message }) => message) ?? [];

/** Meets everything but, perhaps, the length. */
const ofLength = (length: number) => `Aa1!${'x'.repeat(length - 4)}`;

test('a password has 12 to 128 characters', () => {
  for (const length of [12, 13, 127, 128]) {
    expect(password.parse(ofLength(length))).toHaveLength(length);
  }
  expect(messages(ofLength(11))).toEqual(['Needed: At least 12 characters']);
  expect(messages(ofLength(129))).toEqual(['Needed: 128 characters or fewer']);
});

test('a symbol outside the Basic Multilingual Plane is one character', () => {
  const clefs = (count: number) => `Aa1${'𝄞'.repeat(count)}`;
  expect(messages(clefs(8))).toEqual(['Needed: At least 12 characters']);
  expect(messages(clefs(9))).toEqual([]);
  expect(messages(clefs(125))).toEqual([]);
  expect(messages(clefs(126))).toEqual(['Needed: 128 characters or fewer']);
});

test('spaces are symbols, and are never trimmed', () => {
  for (const text of ['Correct horse 1', '  Aa1xxxxxxx', 'Aa1xxxxxxx  ']) {
    expect(password.parse(text)).toBe(text);
  }
});

test.each([
  [
    '',
    { minLength: false, capitalLetter: false, smallLetter: false, number: false, symbol: false },
  ],
  ['maple-violin-42', { capitalLetter: false }],
  ['MAPLE-VIOLIN-42', { smallLetter: false }],
  ['Maple-violin-xx', { number: false }],
  ['Maple1violin42', { symbol: false }],
  ['Maple-violin-42', {}],
  ['Ärger-über-42', {}],
  ['Žába♭kočka42', {}],
  // The accent is a character of its own here, but isn't a symbol.
  ['Cafe\u0301Creme1234', { symbol: false }],
  ['Maple\u200bviolin42', { symbol: false }],
  ['Maple\nviolin42', { symbol: false }],
])('%j is told which requirements it meets', (text, unmet) => {
  const all = {
    minLength: true,
    maxLength: true,
    capitalLetter: true,
    smallLetter: true,
    number: true,
    symbol: true,
  };
  expect(checkPassword(text)).toEqual({ ...all, ...unmet });
  // The schema and the list a form shows can't disagree.
  expect(messages(text)).toEqual(
    passwordRequirements.filter(({ id }) => id in unmet).map(({ message }) => `Needed: ${message}`),
  );
});
