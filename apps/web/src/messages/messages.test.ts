import { passwordRequirements, type FieldProblem } from '@cleffolio/contracts';
import type { ScoreLoadError } from '@cleffolio/score-viewer';
import i18next from 'i18next';
import { afterEach, describe, expect, expectTypeOf, test } from 'vitest';
import enGB from './en-GB.json';
import { describeFieldProblem } from './field-problems.ts';
import { formatDate, formatNumber } from './formats.ts';
import './index.ts';
import { disguise, startTestLanguage } from './test-language.ts';

const { t } = i18next;

afterEach(async () => {
  await i18next.changeLanguage('en-GB');
});

/** A language with other plurals and number formats, and only a few messages. */
async function startPolish(): Promise<void> {
  i18next.addResourceBundle('pl', 'translation', {
    signIn: { passwordLabel: 'Hasło', usernameLabel: '' },
    fieldErrors: {
      too_long_one: 'Najwyżej {{count, number}} znak',
      too_long_few: 'Najwyżej {{count, number}} znaki',
      too_long_many: 'Najwyżej {{count, number}} znaków',
    },
  });
  await i18next.changeLanguage('pl');
}

describe('plurals', () => {
  test.each([
    [0, 'Must be at least 0 characters'],
    [1, 'Must be at least 1 character'],
    [2, 'Must be at least 2 characters'],
    [5000, 'Must be at least 5,000 characters'],
  ])('%i in UK English', (count, text) => {
    expect(t('fieldErrors.too_short', { count })).toBe(text);
  });

  test.each([
    [0, 'Najwyżej 0 znaków'],
    [1, 'Najwyżej 1 znak'],
    [2, 'Najwyżej 2 znaki'],
    [50_000, 'Najwyżej 50\u00a0000 znaków'],
  ])('%i in a language with more forms', async (count, text) => {
    await startPolish();
    expect(t('fieldErrors.too_long', { count })).toBe(text);
  });
});

test('numbers and dates follow the language of the app', async () => {
  const day = '2026-12-29';
  const moment = '2026-12-29T12:00:00.000Z';
  expect(formatNumber(1234.5)).toBe('1,234.5');
  expect(formatDate(day)).toBe('29 December 2026');
  expect(formatDate(moment)).toBe('29 December 2026');
  await startPolish();
  expect(formatNumber(12_345.5)).toBe('12\u00a0345,5');
  expect(formatDate(day)).toBe('29 grudnia 2026');
});

test('a day is the same day in every time zone, and a moment is not', () => {
  const { TZ } = process.env;
  try {
    for (const [zone, shown] of [
      ['Pacific/Honolulu', '28 December 2026'],
      ['Pacific/Auckland', '29 December 2026'],
    ] as const) {
      process.env['TZ'] = zone;
      expect(formatDate('2026-12-29')).toBe('29 December 2026');
      expect(formatDate('2026-12-29T05:00:00.000Z')).toBe(shown);
    }
  } finally {
    if (TZ === undefined) delete process.env['TZ'];
    else process.env['TZ'] = TZ;
  }
});

test('a message that a language lacks shows in English', async () => {
  await startPolish();
  expect(t('signIn.passwordLabel')).toBe('Hasło');
  expect(t('signIn.usernameLabel')).toBe('Username');
  expect(t('signIn.submitButton')).toBe('Sign in');
  expect(t('fieldErrors.too_short', { count: 3 })).toBe('Must be at least 3 characters');
});

test('what users typed is shown as it is', () => {
  for (const displayName of ['<b>Anna</b>', '{{pageTitle}}', '$t(signIn.pageTitle)', "$& $1 $'"]) {
    expect(t('stillSignedInNotices.provider_cancelled.text', { displayName })).toBe(
      `You’re still signed in as ${displayName}. To try again, sign out first.`,
    );
  }
});

describe('the packages give a code or reason, and there is a message for each', () => {
  test('password requirements', () => {
    for (const { id } of passwordRequirements) {
      expect(t(`newPassword.requirementList.${id}`, { count: 12 })).not.toContain(
        'requirementList',
      );
    }
  });

  test('errors of the score viewer', () => {
    expectTypeOf<keyof typeof enGB.scoreErrors>().toEqualTypeOf<ScoreLoadError['code']>();
  });

  test('rules for fields', () => {
    // Every reason is a name that `t` takes, or `describeFieldProblem` wouldn't compile.
    for (const [problem, text] of [
      [{ reason: 'empty' }, 'Must not be empty'],
      [{ reason: 'too_long', limit: 5000 }, 'Must be 5,000 characters or fewer'],
      [{ reason: 'practice_too_short', limit: 1 }, 'Must be at least 1 minute'],
      [{ reason: 'practice_too_long', limit: 24 }, 'Must be 24 hours or less'],
      [{ reason: 'rating_too_low', limit: 1 }, 'Must be at least 1'],
      [{ reason: 'rating_too_high', limit: 5 }, 'Must be 5 or less'],
    ] satisfies [FieldProblem, string][]) {
      expect(describeFieldProblem(t, problem)).toBe(text);
    }
  });
});

describe('the test language', () => {
  test('has an accent on every letter, and is over a third longer', () => {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    expect(disguise(alphabet)).not.toMatch(/[a-z]/i);
    const text = t('waiting.explanationText');
    expect(disguise(text).length).toBeGreaterThan(text.length * 1.3);
  });

  test('keeps the gaps and the app’s name', async () => {
    expect(disguise('Is {{name}} at Cleffolio?')).toMatch(
      /^[^a-z]+\{\{name\}\}[^a-z]+Cleffolio\?$/i,
    );
    await startTestLanguage();
    expect(i18next.language).toBe('en-XA');
    expect(t('fieldErrors.too_short', { count: 3 })).toContain('3');
    expect(t('fieldErrors.too_short', { count: 3 })).not.toMatch(/[a-z]/i);
  });

  test('covers dates, whose words come from the browser', async () => {
    await startTestLanguage();
    expect(formatDate('2026-12-29')).toMatch(/^[^a-z]*$/i);
    expect(formatDate('2026-12-29')).toContain('2026');
    await i18next.changeLanguage('en-GB');
    expect(formatDate('2026-12-29')).toBe('29 December 2026');
  });
});
