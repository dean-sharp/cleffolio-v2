import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../..');
const read = (file: string) => readFileSync(path.join(repoRoot, file), 'utf8');

const TOKENS_FILE = 'apps/web/src/styles/tokens.css';

const tokenForRole: Record<string, string> = {
  Background: 'background',
  'Menu and quiet panels': 'panel',
  Text: 'text',
  'Secondary text': 'text-secondary',
  Lines: 'line',
  Accent: 'accent',
  'Text on accent': 'on-accent',
  Selected: 'selected',
  Banner: 'banner',
  'Form field': 'field',
  'Player bars': 'player-bar',
  'Second chart colour': 'chart-second',
  Delete: 'delete',
  'Needs attention, form errors': 'attention',
  'Calendar, under 30 min': 'calendar-under-30',
  'Calendar, 30 to 39 min': 'calendar-30-to-39',
  'Calendar, 40 min or more': 'calendar-40-or-more',
};

test('every colour in the UI spec has a token with the same light and dark values', () => {
  const rows = read('docs/spec/06-ui-design.md').matchAll(
    /^\| (.+?) \| `(#[0-9a-f]{6})` \| `(#[0-9a-f]{6})` \|$/gm,
  );
  const inSpec = Object.fromEntries(
    [...rows].map(([, role = '', light, dark]) => [tokenForRole[role] ?? role, [light, dark]]),
  );
  const tokens = read(TOKENS_FILE).matchAll(
    /^ {2}--([\w-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\);$/gm,
  );
  const inApp = Object.fromEntries(
    [...tokens].map(([, name = '', light, dark]) => [name, [light, dark]]),
  );

  expect(Object.keys(inSpec)).toHaveLength(Object.keys(tokenForRole).length);
  expect(inApp).toEqual(inSpec);
});

test('the web app uses no colours of its own', () => {
  const files = globSync('apps/web/{src,gallery}/**/*.{css,tsx,ts}', {
    cwd: repoRoot,
  }).filter((file) => path.normalize(file) !== path.normalize(TOKENS_FILE));
  const oneOffs = files.filter((file) =>
    /#[0-9a-f]{3,8}\b(?=[;\s'")])|\b(?:rgb|hsl|oklch|color-mix)a?\(/i.test(read(file)),
  );

  expect(files.length).toBeGreaterThan(5);
  expect(oneOffs).toEqual([]);
});
