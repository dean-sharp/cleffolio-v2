import { builtAppUrl } from './support/built-app.ts';
import { newPassword, signedInState } from './support/people.ts';
import { expect, test } from './support/test.ts';

test('without users, every page leads to setup, which signs the first admin in', async ({
  page,
  baseURL,
}) => {
  for (const app of [baseURL ?? '', builtAppUrl]) {
    const title = page.getByRole('heading', { level: 1 });
    for (const path of ['/', '/settings', '/no-such-page', '/practice']) {
      await page.goto(`${app}${path}`);
      await expect(title).toHaveText('Set up your library');
      await expect(page).toHaveTitle('Set up your library · Cleffolio');
    }

    const username = page.getByRole('textbox', { name: 'Username' });
    const create = page.getByRole('button', { name: 'Create admin account' });
    const password = newPassword();
    await expect(create).toBeDisabled();
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByLabel('Repeat password').fill(password);

    await username.fill('a!');
    await page.getByRole('textbox', { name: 'Email' }).fill('not an address');
    await create.click();
    await expect(username).toBeFocused();
    await expect(username).toHaveAccessibleDescription('Must be at least 3 characters');
    await expect(page.getByRole('textbox', { name: 'Email' })).toHaveAccessibleDescription(
      'Must be a valid email address',
    );

    await username.fill('first-admin');
    await page.getByRole('textbox', { name: 'Email' }).fill('');
    await create.click();
    await expect(title).toHaveText('Practice');
    await page.reload();
    await expect(title).toHaveText('Practice');
  }
  await page.context().storageState({ path: signedInState });
});
