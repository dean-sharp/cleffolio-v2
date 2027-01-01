import i18next from 'i18next';

// Everything here is for the language of the app, which can be another than the browser's. Plurals are
// chosen by i18next, for the same language: `t('…', { count })`.

/** Such as `5,000`. In a message, use `{{count, number}}` instead. */
export function formatNumber(value: number, language = i18next.language): string {
  return new Intl.NumberFormat(language).format(value);
}

/**
 * Such as `29 December 2026`. Takes a day (`calendarDate` in `contracts`), which is the same
 * everywhere, or a moment (`timestamp`), which is shown as the day it was where the reader is.
 */
export function formatDate(date: string, language = i18next.language): string {
  const isDay = !date.includes('T');
  return new Intl.DateTimeFormat(language, {
    dateStyle: 'long',
    // A day on its own is read as midnight in UTC.
    ...(isDay && { timeZone: 'UTC' }),
  }).format(new Date(date));
}
