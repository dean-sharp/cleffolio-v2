import { spawnSync } from 'node:child_process';
import { expect, test } from 'vitest';

const module = JSON.stringify(new URL('crash.ts', import.meta.url).href);

test.each([
  { name: 'while starting', code: `await Promise.reject(new Error('Private title'))` },
  { name: 'later', code: `setTimeout(() => { throw new Error('Private title') })` },
  {
    name: 'in a promise',
    code: `setTimeout(() => void Promise.reject(new Error('Private title')))`,
  },
])('an unexpected error $name is logged without its message', ({ code }) => {
  const script = `import { logCrashes } from ${module};\nlogCrashes();\n${code};`;
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', script], {
    encoding: 'utf8',
    timeout: 20_000,
  });

  expect(result.status).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({ level: 60, err: { type: 'Error' } });
  expect(result.stdout + result.stderr).not.toContain('Private');
});
