import { randomUUID } from 'node:crypto';
import { type Page, expect, test } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';
import { backgrounds, capture, layouts, overflowOf } from './support/layouts.ts';
import { addPerson, newPassword, signIn, withDatabase } from './support/people.ts';
import { allowedDomain, providerName } from './support/provider.ts';

test.use({
  baseURL: builtAppUrl,
  storageState: { cookies: [], origins: [] },
  // The test provider's certificate is made for each run.
  ignoreHTTPSErrors: true,
});
test.describe.configure({ mode: 'parallel' });

const titleOf = (page: Page) => page.getByRole('heading', { level: 1 });
const dialogOf = (page: Page) => page.getByRole('dialog');
const rowOf = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const submit = (page: Page, name: string) =>
  dialogOf(page).getByRole('button', { name, exact: true });

async function openSettings(page: Page, values: Parameters<typeof addPerson>[0] = {}) {
  const person = await addPerson(values);
  await page.goto('/settings');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Settings');
  return person;
}

async function approve(page: Page, subject: string): Promise<void> {
  await expect(titleOf(page)).toHaveText('Test provider');
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Email').fill(`${subject}@${allowedDomain}`);
  await page.getByRole('button', { name: 'Approve' }).click();
}

const newSubject = () => `settings-${randomUUID().slice(0, 8)}`;

/** Signs in someone who has no password. */
async function openWithoutPassword(page: Page): Promise<string> {
  const subject = newSubject();
  await page.goto('/settings');
  await page.getByRole('link', { name: `Continue with ${providerName}` }).click();
  await approve(page, subject);
  await expect(titleOf(page)).toHaveText('Settings');
  return subject;
}

test('the theme is kept in the account, and applies wherever it is signed in', async ({
  page,
  browser,
}) => {
  const person = await openSettings(page);
  const body = page.locator('body');
  await expect(body).toHaveCSS('background-color', backgrounds.light);

  // By keyboard, faster than the server answers.
  await page.getByRole('radio', { name: 'Match device' }).focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeFocused();
  await expect(body).toHaveCSS('background-color', backgrounds.dark);
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeChecked();
  await expect(body).toHaveCSS('background-color', backgrounds.dark);

  const elsewhere = await browser.newPage({ colorScheme: 'light' });
  await elsewhere.goto('/');
  await signIn(elsewhere, person.username, person.password);
  await expect(titleOf(elsewhere)).toHaveText('My library');
  await expect(elsewhere.locator('body')).toHaveCSS('background-color', backgrounds.dark);
  await elsewhere.close();

  // The next person's sign-in screen matches the device again.
  await button(page, 'Sign out').click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(body).toHaveCSS('background-color', backgrounds.light);
});

test('a light theme wins over a dark device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openSettings(page, { theme: 'light' });
  await expect(page.locator('body')).toHaveCSS('background-color', backgrounds.light);
});

test('a theme that can’t be saved goes back, and says so', async ({ page }) => {
  await openSettings(page);
  await page.route('**/api/v1/me', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await page.locator('.segment', { hasText: 'Dark' }).click();
  await expect(page.getByRole('alert')).toContainText('Cleffolio can’t be reached');
  await expect(page.getByRole('radio', { name: 'Match device' })).toBeChecked();
});

test('a new name shows straight away, and an empty or long one is refused', async ({ page }) => {
  await page.setViewportSize({ width: 448, height: 998 });
  await openSettings(page, { displayName: 'Anna' });
  await button(page, 'Change name').click();
  const name = page.getByRole('textbox', { name: 'Name' });
  await expect(name).toBeFocused();
  for (const [text, error] of [
    [' ', /Must not be empty/],
    ['a'.repeat(51), /Must be 50 characters or fewer/],
  ] as const) {
    await name.fill(text);
    await name.press('Enter');
    await expect(name).toHaveAccessibleDescription(error);
    await expect(name).toBeFocused();
  }
  await name.fill('Anna Berg');
  await name.press('Enter');
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(page.getByRole('status')).toContainText('Your name has been changed');
  await expect(rowOf(page, 'Name')).toContainText('Anna Berg');
  await expect(button(page, 'Change name')).toBeFocused();
  await page.getByRole('link', { name: 'Back to More' }).click();
  await expect(page.getByRole('heading', { name: 'Anna Berg' })).toBeVisible();

  await button(page, 'Sign out').click();
  await expect(titleOf(page)).toHaveText('Sign in');
});

test('an email is changed with the password, unless it is taken', async ({ page }) => {
  const email = `${newSubject()}@example.com`;
  const taken = `${newSubject()}@example.com`;
  await addPerson({ email: taken });
  const person = await openSettings(page, { email });
  await button(page, 'Change email').click();
  await expect(dialogOf(page)).toContainText(`Your email is now ${email}.`);
  const input = page.getByRole('textbox', { name: 'New email' });
  const password = page.getByLabel('Your password');
  const change = submit(page, 'Change email');
  await input.fill(taken.toUpperCase());
  await expect(change).toBeDisabled();
  await password.fill('wrong');
  await change.click();
  await expect(password).toHaveAccessibleDescription(/This isn’t your current password/);
  await expect(password).toBeFocused();
  await password.fill(person.password);
  await change.click();
  await expect(input).toHaveAccessibleDescription(/Another account already uses this email/);
  await expect(input).toBeFocused();
  await expect(password).not.toHaveAccessibleDescription(/current password/);

  const next = `${newSubject()}@example.com`;
  await input.fill(next);
  await change.click();
  await expect(page.getByRole('status')).toContainText('Your email has been changed');
  await expect(rowOf(page, 'Email')).toContainText(next);

  await button(page, 'Change email').click();
  await input.fill('');
  await password.fill(person.password);
  await change.click();
  await expect(page.getByRole('status')).toContainText('Your email has been removed');
  await expect(rowOf(page, 'Email')).toContainText('None');
});

test('a changed password signs out the other sessions', async ({ page, browser }) => {
  const person = await openSettings(page);
  const elsewhere = await browser.newPage();
  await elsewhere.goto('/');
  await signIn(elsewhere, person.username, person.password);
  await expect(titleOf(elsewhere)).toHaveText('My library');

  await button(page, 'Change password').click();
  const change = submit(page, 'Change password');
  const fillNew = async (text: string) => {
    await page.getByLabel('New password', { exact: true }).fill(text);
    await page.getByLabel('Repeat new password').fill(text);
  };
  await fillNew(person.password);
  await expect(change).toBeDisabled();
  await page.getByLabel('Current password').fill('wrong');
  await change.click();
  await expect(page.getByLabel('Current password')).toHaveAccessibleDescription(
    'This isn’t your current password',
  );
  await page.getByLabel('Current password').fill(person.password);
  await change.click();
  await expect(page.getByLabel('New password', { exact: true })).toHaveAccessibleDescription(
    /different from your current password/,
  );
  const own = newPassword();
  await fillNew(own);
  await change.click();
  await expect(page.getByRole('status')).toContainText('Your password has been changed');
  await expect(rowOf(page, 'Password')).toContainText(/Changed \d+ \w+ \d{4}/);

  await elsewhere.reload();
  await expect(titleOf(elsewhere)).toHaveText('Sign in');
  await signIn(elsewhere, person.username, own);
  await expect(titleOf(elsewhere)).toHaveText('My library');
  await elsewhere.close();
});

test('the provider is linked, used to sign in, and unlinked', async ({ page }) => {
  const subject = newSubject();
  const person = await openSettings(page, { displayName: 'Anna Berg' });
  await expect(rowOf(page, providerName)).toContainText('Not linked');
  await button(page, `Link ${providerName}`).click();
  const password = page.getByLabel('Your password');
  await password.fill('wrong');
  await submit(page, `Continue with ${providerName}`).click();
  await expect(password).toHaveAccessibleDescription(/This isn’t your current password/);
  await password.fill(person.password);
  await submit(page, `Continue with ${providerName}`).click();
  await approve(page, subject);
  await expect(page).toHaveURL('/settings');
  await expect(page.getByRole('status')).toContainText('Your account is linked');
  await expect(rowOf(page, providerName)).toContainText('Linked');
  await page.reload();
  await expect(rowOf(page, providerName)).toContainText('Linked');
  await expect(page.getByRole('status')).toHaveCount(0);

  await button(page, 'Sign out').click();
  await page.getByRole('link', { name: `Continue with ${providerName}` }).click();
  await approve(page, subject);
  await expect(titleOf(page)).toHaveText('My library');
  await page.goto('/settings');
  await expect(rowOf(page, 'Name')).toContainText('Anna Berg');

  await button(page, `Unlink ${providerName}`).click();
  await password.fill(person.password);
  await submit(page, 'Unlink').click();
  await expect(page.getByRole('status')).toContainText('The link has been removed');
  await expect(rowOf(page, providerName)).toContainText('Not linked');
});

test('a provider account of someone else can’t be linked, and cancelling changes nothing', async ({
  page,
}) => {
  const subject = await openWithoutPassword(page);
  await button(page, 'Sign out').click();
  await expect(titleOf(page)).toHaveText('Sign in');
  const person = await openSettings(page);
  const goToProvider = async () => {
    await button(page, `Link ${providerName}`).click();
    await page.getByLabel('Your password').fill(person.password);
    await submit(page, `Continue with ${providerName}`).click();
  };
  await goToProvider();
  await approve(page, subject);
  await expect(page.getByRole('alert')).toContainText('belongs to someone else');
  await goToProvider();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alert')).toContainText('Signing in was cancelled');
  await expect(rowOf(page, providerName)).toContainText('Not linked');

  // With the browser's own button, the dialog can be used again.
  await goToProvider();
  await expect(titleOf(page)).toHaveText('Test provider');
  await page.goBack();
  await expect(titleOf(page)).toHaveText('Settings');
  await page.keyboard.press('Escape');
  await expect(dialogOf(page)).toHaveCount(0);
});

test('someone without a password signs in again to change their email and set one', async ({
  page,
}) => {
  const subject = await openWithoutPassword(page);
  await expect(rowOf(page, providerName)).toContainText('your only way to sign in');
  await expect(page.getByRole('button', { name: /^Unlink/ })).toHaveCount(0);

  const signInAgain = submit(page, `Continue with ${providerName}`);
  await button(page, 'Change email').click();
  await signInAgain.click();
  await approve(page, newSubject());
  await expect(page.getByRole('alert')).toContainText('isn’t the account linked to yours');

  await button(page, 'Change email').click();
  await signInAgain.click();
  await approve(page, subject);
  await expect(page).toHaveURL('/settings');
  const next = `${newSubject()}@example.com`;
  await expect(page.getByLabel('Your password')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'New email' }).fill(next);
  await submit(page, 'Change email').click();
  await expect(rowOf(page, 'Email')).toContainText(next);

  await button(page, 'Set a password').click();
  await signInAgain.click();
  await approve(page, subject);
  const own = newPassword();
  await expect(page.getByLabel('Current password')).toHaveCount(0);
  await page.getByLabel('New password', { exact: true }).fill(own);
  await page.getByLabel('Repeat new password').fill(own);
  await submit(page, 'Set password').click();
  await expect(page.getByRole('status')).toContainText('You now have a password');
  await expect(rowOf(page, providerName).getByRole('button', { name: /^Unlink/ })).toBeVisible();

  await button(page, 'Sign out').click();
  await signIn(page, subject, own);
  await expect(titleOf(page)).toHaveText('My library');
});

test('a confirmation the server doesn’t know of leads back to signing in again', async ({
  page,
}) => {
  await openWithoutPassword(page);
  await page.goto('/settings?providerReturn=confirmed_change_email');
  await page.getByRole('textbox', { name: 'New email' }).fill('new@example.com');
  await submit(page, 'Change email').click();
  await expect(dialogOf(page).getByRole('alert')).toContainText('You need to sign in again');
  await expect(submit(page, `Continue with ${providerName}`)).toBeVisible();
});

test('what changed in another tab is explained', async ({ page }) => {
  const person = await openSettings(page);
  const identity = { issuer: 'https://provider.example', subject: newSubject() };
  await withDatabase((database) => database.identities.create({ userId: person.id, ...identity }));
  await page.reload();
  const openUnlink = async () => {
    await button(page, `Unlink ${providerName}`).click();
    await page.getByLabel('Your password').fill(person.password);
  };
  await openUnlink();
  await withDatabase(async (database) => {
    for (const { id } of await database.identities.listForUser(person.id)) {
      await database.identities.delete(id);
    }
  });
  await submit(page, 'Unlink').click();
  await expect(dialogOf(page).getByRole('alert')).toContainText('No sign-in provider is linked');
  await submit(page, 'Cancel').click();
  await expect(rowOf(page, providerName)).toContainText('Not linked');

  await withDatabase((database) => database.identities.create({ userId: person.id, ...identity }));
  await page.reload();
  await openUnlink();
  await withDatabase((database) => database.users.update(person.id, { passwordHash: null }));
  await submit(page, 'Unlink').click();
  await expect(dialogOf(page).getByRole('alert')).toContainText('This is your only way to sign in');
});

test('a session that ended leads to sign-in', async ({ page }) => {
  const person = await openSettings(page);
  await button(page, 'Change name').click();
  await withDatabase((database) => database.sessions.deleteForUser(person.id));
  await submit(page, 'Change name').click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('status')).toContainText('You have been signed out');
});

for (const { name, use } of layouts) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${name}, ${colorScheme}`, () => {
      test.use({ ...use, colorScheme });

      test('settings fit and are easy to tap', async ({ page }, testInfo) => {
        const long = 'a'.repeat(50);
        await openSettings(page, {
          displayName: long,
          email: `${randomUUID()}${long}@example.com`,
        });
        await expect(rowOf(page, providerName)).toBeVisible();
        const check = async (screen: string) => {
          await capture(page, testInfo, `${screen}-${name}-${colorScheme}`, { fullPage: true });
          expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
          const sizes = await page
            .locator('main button, main .segment, .field-control')
            .evaluateAll((elements) =>
              elements.map((element) => {
                const { width, height } = element.getBoundingClientRect();
                return Math.min(width, height);
              }),
            );
          expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
        };
        await check('settings');
        for (const dialog of ['Change name', 'Change email', 'Change password']) {
          await button(page, dialog).click();
          await expect(dialogOf(page)).toBeVisible();
          await check(dialog);
          expect(await overflowOf(dialogOf(page))).toBeLessThanOrEqual(0);
          await page.keyboard.press('Escape');
          await expect(button(page, dialog)).toBeFocused();
        }
      });
    });
  }
}
