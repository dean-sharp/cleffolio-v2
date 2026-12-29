import { expect, test } from 'vitest';
import { calendarDate, id, timestamp } from './values.ts';

test('an ID is a lower-case UUID', () => {
  const uuid = '3f2b8c1e-9d4a-4e6f-8a7b-1c2d3e4f5a6b';
  expect(id.safeParse(uuid).success).toBe(true);
  expect(id.safeParse(uuid.toUpperCase()).success).toBe(false);
  expect(id.safeParse('../../etc/passwd').success).toBe(false);
  expect(id.safeParse(`${uuid}\n`).success).toBe(false);
});

test('a timestamp is what toISOString() writes, and nothing else', () => {
  expect(timestamp.safeParse(new Date(0).toISOString()).success).toBe(true);
  for (const other of [
    '2026-12-29',
    '2026-12-29T10:00:00Z',
    '2026-12-29T10:00:00.000',
    '2026-12-29T10:00:00.000+01:00',
    '2026-02-30T10:00:00.000Z',
  ]) {
    expect(timestamp.safeParse(other).success, other).toBe(false);
  }
});

test('a calendar date is a real day without a time', () => {
  expect(calendarDate.safeParse('2028-02-29').success).toBe(true);
  expect(calendarDate.safeParse('2026-02-29').success).toBe(false);
  expect(calendarDate.safeParse('2026-12-29T00:00:00.000Z').success).toBe(false);
});
