import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';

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
  await expect(page.getByText('/api/health/ready', { exact: true })).toBeVisible();
  expect(elsewhere).toEqual([]);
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
