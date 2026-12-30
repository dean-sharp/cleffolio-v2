import { expect, test } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';

test.use({ baseURL: builtAppUrl });

test('the API serves the web app, and a link still works after a refresh', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My library' })).toBeVisible();

  await page.goto('/practice');
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Practice' })).toBeVisible();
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
