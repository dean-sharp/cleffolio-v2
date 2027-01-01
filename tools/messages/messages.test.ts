import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { findProblems, mainLanguage, messagesFolder, readGaps } from './messages.ts';

const read = (language: string) =>
  readFileSync(path.join(messagesFolder, `${language}.json`), 'utf8');
const languages = readdirSync(messagesFolder)
  .filter((file) => file.endsWith('.json'))
  .map((file) => path.basename(file, '.json'));

test.each(languages)('%s.json is valid, and has nothing that UK English lacks', (language) => {
  const main = language === mainLanguage ? undefined : readGaps(read(mainLanguage));
  expect(findProblems(language, read(language), main)).toEqual([]);
});

test('UK English is one of them', () => {
  expect(languages).toContain(mainLanguage);
});

const english = JSON.stringify({
  greeting: { title: 'Hello {{name}}', text: 'Welcome' },
  pieces_one: '{{count, number}} piece by {{name}}',
  pieces_other: '{{count, number}} pieces by {{name}}',
});

describe('UK English', () => {
  test.each([
    ['{', /^isn’t JSON/],
    ['[]', /^isn’t an object/],
    ['{ "a": "One", "a": "Two" }', /the same name twice/],
    ['{ "a": { "b": "One: \\"x\\": two", "b": "Two" } }', /the same name twice/],
    ['{ "a": 1 }', /^a: isn’t text/],
    ['{ "a": ["One"] }', /^a: isn’t text/],
    ['{ "a": null }', /^a: isn’t text/],
    ['{ "a": { "b": " " } }', /^a\.b: is empty/],
    ['{ "a.b": "One" }', /^a\.b: the name/],
    ['{ "a-b": "One" }', /^a-b: the name/],
    ['{ "a": "Hello {{name}" }', /^a: a gap must be/],
    ['{ "a": "Hello {{name, upper}}" }', /^a: a gap must be/],
    ['{ "a": "Hello $t(b)" }', /^a: may not contain another/],
    ['{ "a_other": "{{count, number}} pieces" }', /^a_other: also needs one/],
    ['{ "a_few": "x", "a_one": "x", "a_other": "x" }', /^a_few: the language has no plural form/],
    ['{ "a": "x", "a_one": "x", "a_other": "x" }', /^a_one: is there without/],
  ])('%s is refused', (json, problem) => {
    expect(findProblems('en-GB', json)).toContainEqual(expect.stringMatching(problem));
  });

  test('a good file has no problems', () => {
    expect(findProblems('en-GB', english)).toEqual([]);
  });

  test('the gaps of a message are known by the name that code uses', () => {
    expect(readGaps(english)).toEqual(
      new Map([
        ['greeting.title', new Set(['name'])],
        ['greeting.text', new Set()],
        ['pieces', new Set(['count', 'name'])],
      ]),
    );
  });
});

describe('another language', () => {
  const check = (messages: object, language = 'pl') =>
    findProblems(language, JSON.stringify(messages), readGaps(english));

  test('may lack messages and gaps, and have its own plural forms', () => {
    expect(check({})).toEqual([]);
    expect(check({ greeting: { title: 'Cześć', text: '' } })).toEqual([]);
    expect(
      check({
        pieces_one: 'Utwór',
        pieces_few: '{{count, number}} utwory',
        pieces_many: '{{name}}',
      }),
    ).toEqual([]);
  });

  test.each([
    [{ goodbye: 'Pa' }, 'goodbye: UK English has no such message'],
    [{ greeting: 'Cześć' }, 'greeting: UK English has no such message'],
    [
      { greeting: { title_other: 'Cześć' } },
      'greeting.title_other: UK English has no such message',
    ],
    [{ pieces: 'Utwory' }, 'pieces: UK English has no such message'],
    [{ greeting: { text: 'Cześć {{name}}' } }, 'greeting.text: UK English has no {{name}} in it'],
    [{ pieces_two: 'Utwory' }, 'pieces_two: the language has no plural form “two”'],
  ])('%j is refused', (messages, problem) => {
    expect(check(messages)).toEqual([problem]);
  });

  test('a file that isn’t named after a language is refused', () => {
    expect(check({}, 'polish_')).toEqual(['isn’t named after a language, such as fr.json']);
  });
});
