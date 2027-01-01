import i18next from 'i18next';
import enGB from './en-GB.json';
import { addMadeUpLanguage } from './formats.ts';

/** The code that browsers and other tools use for English with made-up accents. */
export const testLanguage = 'en-XA';

const accented: Record<string, string> = Object.fromEntries(
  Array.from('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', (letter, index) => [
    letter,
    Array.from('áƀçðéƒĝĥîĵǩĺɱñöþǫŕšţûṽŵẋýžÁƁÇÐÉƑĜĤÎĴǨĹṀÑÖÞǪŔŠŢÛṼŴẊÝŽ')[index] ?? letter,
  ]),
);

/**
 * The same text with an accent on every letter, so that any plain letter on a screen gives away
 * wording that isn't a message. Vowels are doubled, which makes it over a third longer, as other
 * languages often are. Gaps and the app's name stay as they are.
 */
export const disguise = (text: string): string =>
  text
    .split(/(\{\{.*?\}\}|Cleffolio)/)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(/[aeiou]/gi, '$&$&').replace(/[a-z]/gi, (letter) => accented[letter] ?? ''),
    )
    .join('');

interface Messages {
  readonly [name: string]: string | Messages;
}

const disguiseAll = (messages: Messages): Messages =>
  Object.fromEntries(
    Object.entries(messages).map(([name, message]) => [
      name,
      typeof message === 'string' ? disguise(message) : disguiseAll(message),
    ]),
  );

export async function startTestLanguage(): Promise<void> {
  i18next.addResourceBundle(testLanguage, 'translation', disguiseAll(enGB));
  addMadeUpLanguage(testLanguage, disguise);
  await i18next.changeLanguage(testLanguage);
}

/** `?testLanguage=on` in the address turns it on for this tab, and `?testLanguage=off` turns it off. */
export async function showTestLanguageIfAsked(): Promise<void> {
  const name = 'testLanguage';
  const asked = new URLSearchParams(window.location.search).get(name);
  if (asked) sessionStorage.setItem(name, asked);
  if (sessionStorage.getItem(name) === 'on') await startTestLanguage();
}
