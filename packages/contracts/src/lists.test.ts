import { expect, test } from 'vitest';
import { listQuery } from './lists.ts';

const query = listQuery(['title', 'createdAt'], { sort: 'createdAt', order: 'desc' });

test('an empty query gets the defaults', () => {
  expect(query.parse({})).toEqual({ limit: 50, offset: 0, sort: 'createdAt', order: 'desc' });
});

test('text from the query string is converted', () => {
  expect(query.parse({ limit: '100', offset: '200', sort: 'title', order: 'asc' })).toEqual({
    limit: 100,
    offset: 200,
    sort: 'title',
    order: 'asc',
  });
});

test.each([
  { limit: '0' },
  { limit: '101' },
  { limit: '' },
  { limit: '1.5' },
  { limit: '0x10' },
  { limit: '1e1' },
  { limit: ' 5' },
  { limit: 'many' },
  { limit: ['1', '2'] },
  { offset: '-1' },
  { offset: '' },
  { offset: '99999999999999999999' },
  { sort: 'ownerId' },
  { order: 'up' },
])('%o is refused', (input) => {
  expect(query.safeParse(input).success).toBe(false);
});
