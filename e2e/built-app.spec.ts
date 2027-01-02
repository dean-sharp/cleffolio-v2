import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { builtAppUrl } from './support/built-app.ts';
import { expect, test } from './support/test.ts';

test.use({ baseURL: builtAppUrl });

const publicFolder = path.join(import.meta.dirname, '../apps/api/public');

test('the API serves the web app, and a link still works after a refresh', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();

  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
});

test('the icons that the page links to are in the built app', async ({ page }) => {
  await page.goto('/');
  const links = await page
    .locator('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('href') ?? ''));
  expect(links).toHaveLength(4);
  for (const url of ['/favicon.ico', ...links]) {
    const response = await page.request.get(url);
    expect(response.headers()['content-type'], url).toMatch(
      /^(image\/|application\/manifest\+json)/,
    );
  }
});

test('the API’s documentation opens, and asks other sites for nothing', async ({ page }) => {
  const elsewhere: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== builtAppUrl) elsewhere.push(url.href);
  });

  await page.goto('/api/docs');
  await page.getByText('/api/health/ready', { exact: true }).click();
  await page.getByRole('button', { name: 'Try it out' }).click();
  await page.getByRole('button', { name: 'Execute' }).click();
  await expect(page.getByText('"status": "ready"').first()).toBeVisible();
  const logo = page.locator('.topbar-wrapper img');
  await expect(logo).toHaveJSProperty('complete', true);
  expect(await logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  expect(elsewhere).toEqual([]);
});

test('the browser refuses what the app never needs, and the tests notice', async ({
  page,
  policyViolations,
}) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
  const attempts = {
    'an inline script': () => {
      document.body.append(
        Object.assign(document.createElement('script'), { textContent: 'document.title = "x"' }),
      );
    },
    'a script from elsewhere': () => {
      const src = 'https://elsewhere.example/x.js';
      document.body.append(Object.assign(document.createElement('script'), { src }));
    },
    'a connection to elsewhere': () => {
      fetch('https://elsewhere.example/').catch(() => undefined);
    },
    // Through a timer, because Playwright's own code isn't held to the policy.
    eval: `void setTimeout('document.title = "x"')`,
  };
  for (const [name, attempt] of Object.entries(attempts)) {
    await page.evaluate(attempt);
    // The page's own report, which comes after any from the browser.
    await expect
      .poll(() => policyViolations.join('\n'), name)
      .toMatch(/^Content Security Policy: (script|connect)-src/m);
    // Expected here, so it doesn't fail this test.
    policyViolations.length = 0;
  }
  await expect(page).toHaveTitle('My library · Cleffolio');
});

test('the app can’t be put in a frame', async ({ page, policyViolations }) => {
  await page.goto('/');
  // From the app's own page, because the browser has other reasons to refuse a frame from elsewhere.
  await page.evaluate(() => {
    document.body.append(Object.assign(document.createElement('iframe'), { src: '/' }));
  });
  await expect.poll(() => policyViolations.join('\n')).toContain('frame-ancestors');
  await expect(page.frameLocator('iframe').getByRole('heading')).toHaveCount(0);
  // Expected here, so it doesn't fail this test.
  policyViolations.length = 0;
});

test('the test language is not in the built app', async ({ page }) => {
  await page.goto('/?testLanguage=on');
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-GB');
  const files = readdirSync(publicFolder, { recursive: true, encoding: 'utf8' }).filter((file) =>
    file.endsWith('.js'),
  );
  const scripts = files.map((file) => readFileSync(path.join(publicFolder, file), 'utf8')).join();
  // So that this fails if the files aren't the app's.
  expect(scripts).toContain('Set up your library');
  expect(scripts).not.toMatch(/testLanguage|en-XA/);
});
