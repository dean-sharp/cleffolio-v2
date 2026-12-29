import { expect, test } from '@playwright/test';

test('the web app loads', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cleffolio' })).toBeVisible();
});
