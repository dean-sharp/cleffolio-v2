import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';
import { isValidTitle, titleTypes } from './pr-title.ts';

test.each([
  'feat: add tag filter to the library (DEV-42)',
  'feat(viewer): add page turning by pedal (DEV-42)',
  'feat!: drop the old API (DEV-42)',
  'feat(api)!: drop the old API (DEV-42)',
  'fix: handle (nested) brackets: and colons (DEV-7)',
])('accepts %j', (title) => {
  expect(isValidTitle(title)).toBe(true);
});

test.each([
  '',
  'DEV-2: update README status line',
  'WIP feat: add tag filter (DEV-42)',
  'add tag filter (DEV-42)',
  'feature: add tag filter (DEV-42)',
  'Feat: add tag filter (DEV-42)',
  'feat add tag filter (DEV-42)',
  'feat:add tag filter (DEV-42)',
  'feat:  add tag filter (DEV-42)',
  'feat(): add tag filter (DEV-42)',
  'feat!(api): add tag filter (DEV-42)',
  'feat: add tag filter',
  'feat: add tag filter DEV-42',
  'feat: add tag filter(DEV-42)',
  'feat: add tag filter (DEV-42) ',
  'feat: (DEV-42)',
])('refuses %j', (title) => {
  expect(isValidTitle(title)).toBe(false);
});

test('the types are the ones in CONTRIBUTING.md', () => {
  const contributing = readFileSync(
    path.join(import.meta.dirname, '../../CONTRIBUTING.md'),
    'utf8',
  );
  const section = contributing.split('### Title types')[1]?.split('\n- ')[0] ?? '';
  const documented = [...section.matchAll(/^\| `(\w+)` \|/gm)].map((match) => match[1]);

  expect(documented).toEqual([...titleTypes]);
});

test.each([
  ['feat: add tag filter (DEV-42)', 0],
  ['add tag filter', 1],
])('the command exits for %j with %i', (title, status) => {
  const result = spawnSync(process.execPath, [path.join(import.meta.dirname, 'pr-title.ts')], {
    env: { ...process.env, PR_TITLE: title },
    encoding: 'utf8',
  });

  expect(result.status).toBe(status);
  expect(result.stderr.includes('CONTRIBUTING.md')).toBe(status === 1);
});
