import i18next from 'i18next';

// Everything here is for the language of the app, which can be another than the browser's. Plurals are
// chosen by i18next, for the same language: `t('…', { count })`.

/** Such as `5,000`. In a message, use `{{count, number}}` instead. */
export function formatNumber(value: number, language = i18next.language): string {
  return new Intl.NumberFormat(language).format(value);
}

const madeUpLanguages = new Map<string, (text: string) => string>();

/** For a language that `Intl` doesn't know: what to do to the English words in a date. */
export function addMadeUpLanguage(language: string, change: (text: string) => string): void {
  madeUpLanguages.set(language, change);
}

/**
 * Such as `29 December 2026`. Takes a day (`calendarDate` in `contracts`), which is the same
 * everywhere, or a moment (`timestamp`), which is shown as the day it was where the reader is.
 */
export function formatDate(date: string, language = i18next.language): string {
  const isDay = !date.includes('T');
  const text = new Intl.DateTimeFormat(language, {
    dateStyle: 'long',
    // A day on its own is read as midnight in UTC.
    ...(isDay && { timeZone: 'UTC' }),
  }).format(new Date(date));
  return madeUpLanguages.get(language)?.(text) ?? text;
}
