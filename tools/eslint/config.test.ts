import path from 'node:path';
import { ESLint } from 'eslint';
import { expect, test } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../..');

// Loading the whole ESLint config is slow on a busy machine, so allow more than the default 5 s.
test('the import rules apply to .jsx files', { timeout: 30_000 }, async () => {
  const eslint = new ESLint({ cwd: repoRoot });
  const code = `import '@cleffolio/db';\nexport const X = () => <p />;\n`;
  const filePath = path.join(repoRoot, 'apps/web/src/x.jsx');
  const [result] = await eslint.lintText(code, { filePath });

  expect(result?.messages.map((message) => message.ruleId)).toEqual([
    'cleffolio/import-boundaries',
  ]);
});

test('the API may only log fixed text', { timeout: 30_000 }, async () => {
  const eslint = new ESLint({ cwd: repoRoot });
  const lint = async (call: string) => {
    const code = `import type { FastifyRequest } from 'fastify';
export function log(request: FastifyRequest, title: string, error: Error): void {
  ${call};
}
export const used = [log];
`;
    // An existing file, because the rules that use types need one.
    const filePath = path.join(repoRoot, 'apps/api/src/errors.ts');
    const [result] = await eslint.lintText(code, { filePath });
    return result?.messages
      .map((message) => message.ruleId)
      .filter((rule) => rule === 'no-restricted-syntax' || rule === 'no-console');
  };

  expect(await lint("request.log.info({ title }, 'Added')")).toEqual([]);
  for (const call of [
    'request.log.info(title)',
    'request.log.error(error)',
    'request.log.info(`Added ${title}`)',
    "request.log.info('Added ' + title)",
    "request.log.info('Added %s', title)",
    'request.log.error({ err: error }, error.message)',
    'const { log } = request; log.info(title)',
    'const logger = request.log; logger.info(title)',
    'request.log.child({}).info(title)',
  ]) {
    expect(await lint(call), call).toEqual(['no-restricted-syntax']);
  }
  expect(await lint('console.log(title)')).toEqual(['no-console']);
});

test(
  'the end-to-end tests use the `test` that checks the policy',
  { timeout: 30_000 },
  async () => {
    const eslint = new ESLint({ cwd: repoRoot });
    const filePath = path.join(repoRoot, 'e2e/built-app.spec.ts');
    const lint = async (from: string) => {
      const code = `import { expect, test } from '${from}';\ntest('x', () => { expect(1).toBe(1); });\n`;
      const [result] = await eslint.lintText(code, { filePath });
      return result?.messages.map((message) => message.ruleId);
    };

    expect(await lint('./support/test.ts')).toEqual([]);
    expect(await lint('@playwright/test')).toEqual(['@typescript-eslint/no-restricted-imports']);
  },
);

/** For each line in a screen, the rules of this repository that it breaks. */
async function rulesBrokenBy(lines: readonly string[]): Promise<Record<string, string[]>> {
  const eslint = new ESLint({ cwd: repoRoot });
  // An existing file, because the rules that use types need one.
  const filePath = path.join(repoRoot, 'apps/web/src/pages/MorePage.tsx');
  const before = `import type { TFunction } from 'i18next';
interface Props { t: TFunction; name: string; busy: boolean; count: number; set: (x: object) => void }
export function X({ t, name, busy, count, set }: Props, error: { code: string; message: string }) {
  return [
`;
  const code = `${before}${lines.map((line) => `${line},\n`).join('')}  ];\n}\n`;
  const [result] = await eslint.lintText(code, { filePath });
  const first = before.split('\n').length;
  return Object.fromEntries(
    lines.map((text, index) => [
      text,
      (result?.messages ?? [])
        .filter(({ line }) => line === first + index)
        .map(({ ruleId }) => ruleId ?? 'not valid')
        .filter((rule) => /^(cleffolio|no-restricted-syntax|not valid)/.test(rule)),
    ]),
  );
}
/** What each of these lines should come to. */
const each = (lines: readonly string[], ...rules: string[]) =>
  Object.fromEntries(lines.map((line) => [line, rules]));

test('wording can’t be typed into a screen', { timeout: 30_000 }, async () => {
  const typed = [
    '<p>Hello</p>',
    '<p>{name} pieces</p>',
    `<p>{'Hello'}</p>`,
    `<p>{busy ? t('common.loadingStatus') : 'Save'}</p>`,
    `<p>{busy && 'Saving'}</p>`,
    '<p>{`Hello ${name}`}</p>',
    `<p>{'Hello ' + name}</p>`,
    '<X label="Title" />',
    '<X label={`Delete ${name}`} />',
    '<X repeatLabel="Again" />',
    '<X hint="Optional" />',
    `<X error={busy ? 'Wrong' : undefined} />`,
    '<input placeholder="Optional" />',
    '<p title="More">{name}</p>',
    '<nav aria-label="Main" />',
    '<img alt="Cover" />',
    `set({ label: 'Title' })`,
    `set({ username: 'Enter your username' })`,
    `(document.title = 'Library')`,
    `() => { const label = busy ? name : 'Save'; return <p>{label}</p>; }`,
    `() => { const action = 'Save'; return <p>{action}</p>; }`,
    `() => { const action = 'Save'; return <X hint={action} />; }`,
    `() => { const labels = ['Save']; return labels; }`,
    `<p>{['Save'].map((word) => <b key={word}>{word}</b>)}</p>`,
    `() => { const words = ['Save']; return <p>{words.map((word) => word)}</p>; }`,
  ];
  const allowed = [
    `<p>{t('common.loadingStatus')}</p>`,
    `<X label={t('common.loadingStatus')} type="text" className="field wide" />`,
    '<p>{name} · {name}</p>',
    '<a href="/more">{name}</a>',
    '<path d="M4 4h4v16H4zM8 4h4v16H8z" />',
    `new Error('This is for a developer')`,
    `<p>{['/more', '/books'].map((to) => <a key={to} href={to}>{name}</a>)}</p>`,
    `() => { const label = t('common.loadingStatus'); return <p>{label}</p>; }`,
    `() => { const { length: size } = 'Save'; return <p>{size}</p>; }`,
  ];
  expect(await rulesBrokenBy([...typed, ...allowed])).toEqual({
    ...each(typed, 'cleffolio/typed-wording'),
    ...each(allowed),
  });
});

test('a message needs a name that exists and all its values', { timeout: 30_000 }, async () => {
  const wrong = [
    `t('common.noSuchStatus')`,
    `t('browserTab.title')`,
    `t('browserTab.title', { title: name })`,
    `t('browserTab.title', { pageTitle: busy ? name : undefined })`,
    `t('browserTab.title', busy ? { pageTitle: name } : {})`,
    `t('fieldErrors.too_short')`,
    `t(['browserTab.title'])`,
    `t(name as never)`,
    '<Trans i18nKey="browserTab.title" />',
  ];
  const right = [
    `t('common.loadingStatus')`,
    `t('browserTab.title', { pageTitle: name })`,
    `t('fieldErrors.too_short', { count })`,
    `t(busy ? 'common.loadingStatus' : 'common.signOutButton')`,
  ];
  expect(await rulesBrokenBy([...wrong, ...right])).toEqual({
    ...each(wrong, 'cleffolio/message-values'),
    ...each(right),
  });
});

test('a screen can’t show the message of an error', { timeout: 30_000 }, async () => {
  const wrong = [
    '<p>{error.message}</p>',
    `<p>{error['message']}</p>`,
    '() => { const { message } = error; return message; }',
    `() => { const { 'message': text } = error; return text; }`,
    '<p>{String(error)}</p>',
    '<p>{error.toString()}</p>',
  ];
  const right = ['<p>{error.code}</p>', '<p key={String(count)}>{name}</p>'];
  expect(await rulesBrokenBy([...wrong, ...right])).toEqual({
    ...each(wrong, 'no-restricted-syntax'),
    ...each(right),
  });
});
