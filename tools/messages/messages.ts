import path from 'node:path';

export const messagesFolder = path.resolve(import.meta.dirname, '../../apps/web/src/messages');

/** UK English, which the other languages are compared with. */
export const mainLanguage = 'en-GB';

/** `{{name}}`, or `{{name, number}}`, which src/messages/index.ts formats. */
const gap = /\{\{([A-Za-z]+)(?:, number)?\}\}/g;
const pluralEnding = /_(zero|one|two|few|many|other)$/;

/** Every message by its full name, such as `signIn.passwordLabel`, with the gaps in it. */
export type MessageGaps = ReadonlyMap<string, ReadonlySet<string>>;

const isGroup = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function* entriesOf(
  group: Record<string, unknown>,
  prefix = '',
): Generator<[name: string, value: unknown, ownName: string]> {
  for (const [name, value] of Object.entries(group)) {
    yield [`${prefix}${name}`, value, name];
    if (isGroup(value)) yield* entriesOf(value, `${prefix}${name}.`);
  }
}

const gapsIn = (text: string) => Array.from(text.matchAll(gap), ([, name = '']) => name);

/** The name that code uses. The plural forms of a message share one, and need a `count`. */
const nameInCode = (name: string) => name.replace(pluralEnding, '');

/** What each message needs, by the name that code uses. The file must be valid. */
export function readGaps(json: string): MessageGaps {
  const gaps = new Map<string, Set<string>>();
  for (const [name, text] of entriesOf(JSON.parse(json) as Record<string, unknown>)) {
    if (typeof text !== 'string') continue;
    const used = gaps.get(nameInCode(name)) ?? new Set();
    gaps.set(nameInCode(name), used);
    if (pluralEnding.test(name)) used.add('count');
    for (const value of gapsIn(text)) used.add(value);
  }
  return gaps;
}

/** JSON takes the last of two values with the same name, and says nothing about the first. */
function countNames(json: string): number {
  // Whole strings at a time, so that nothing inside one is taken for a name.
  return Array.from(json.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?/g)).filter(([, colon]) => colon).length;
}

/**
 * What is wrong with the messages file of a language. `main` is what UK English has, and is left out
 * when checking UK English itself. Another language may lack a message, which then shows in English.
 */
export function findProblems(language: string, json: string, main?: MessageGaps): string[] {
  let parsed: unknown;
  let plurals: Intl.PluralRules;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    return [`isn’t JSON: ${String(error)}`];
  }
  try {
    plurals = new Intl.PluralRules(language);
  } catch {
    return ['isn’t named after a language, such as fr.json'];
  }
  if (!isGroup(parsed)) return ['isn’t an object'];

  const problems: string[] = [];
  const entries = [...entriesOf(parsed)];
  if (countNames(json) !== entries.length) problems.push('has the same name twice in one group');

  const forms: string[] = plurals.resolvedOptions().pluralCategories;
  const names = new Set(entries.map(([name]) => name));
  for (const [name, text, ownName] of entries) {
    if (!/^[A-Za-z_]+$/.test(ownName)) {
      problems.push(`${name}: the name may only have letters and _`);
    }
    if (isGroup(text)) continue;
    if (typeof text !== 'string') {
      problems.push(`${name}: isn’t text`);
      continue;
    }
    // Translation software can write an empty text for a message that isn't translated yet.
    if (main && text === '') continue;
    if (text.trim() === '') problems.push(`${name}: is empty`);
    if (/\{\{|\}\}/.test(text.replace(gap, ''))) {
      problems.push(`${name}: a gap must be {{value}} or {{value, number}}`);
    }
    if (text.includes('$t(')) problems.push(`${name}: may not contain another message`);

    const form = pluralEnding.exec(name)?.[1];
    if (form && !forms.includes(form)) {
      problems.push(`${name}: the language has no plural form “${form}”`);
    }
    if (!main) {
      const missing = form ? forms.filter((each) => !names.has(`${nameInCode(name)}_${each}`)) : [];
      if (missing.length > 0) problems.push(`${name}: also needs ${missing.join(' and ')}`);
      if (form && names.has(nameInCode(name))) {
        problems.push(`${name}: is there without a plural form too`);
      }
      continue;
    }
    const known = main.get(nameInCode(name));
    if (!known || Boolean(form) !== known.has('count')) {
      problems.push(`${name}: UK English has no such message`);
      continue;
    }
    for (const value of gapsIn(text)) {
      if (!known.has(value)) problems.push(`${name}: UK English has no {{${value}}} in it`);
    }
  }
  return problems;
}
