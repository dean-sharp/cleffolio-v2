import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';
import { backgrounds, capture, layouts, overflowOf } from './support/layouts.ts';
import { addPerson, newPassword, signIn, withDatabase } from './support/people.ts';
import { allowedDomain, providerName } from './support/provider.ts';
import { expect, test } from './support/test.ts';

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

const newSubject = () => `settings-${randomUUID().slice(0, 8)}`;

async function signInThroughProvider(page: Page, subject: string, email: string): Promise<void> {
  await page.getByRole('link', { name: `Continue with ${providerName}` }).click();
  await expect(titleOf(page)).toHaveText('Test provider');
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Approve' }).click();
  await expect(titleOf(page)).toHaveText('Settings');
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

test('on a short screen, the notice about a change scrolls into view', async ({ page }) => {
  await page.setViewportSize({ width: 448, height: 360 });
  await openSettings(page);
  await button(page, 'Change name').click();
  const name = page.getByRole('textbox', { name: 'Name' });
  await name.fill('Anna Berg');
  // The notice appears at the top, so start as far from it as the page goes.
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await expect(titleOf(page)).not.toBeInViewport();
  await name.press('Enter');
  const notice = page.getByRole('status');
  await expect(notice).toContainText('Your name has been changed');
  await expect(notice).toBeInViewport({ ratio: 1 });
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

test('someone who signs in through the provider sees which, and can only change their name', async ({
  page,
}) => {
  const subject = newSubject();
  await page.goto('/settings');
  await signInThroughProvider(page, subject, `${subject}@${allowedDomain}`);
  await expect(rowOf(page, providerName)).toContainText('You sign in with this');
  await expect(rowOf(page, 'Email')).toContainText(`${subject}@${allowedDomain}`);
  await expect(rowOf(page, 'Password')).toHaveCount(0);
  await expect(page.getByRole('listitem').getByRole('button')).toHaveCount(1);
  await expect(button(page, 'Change name')).toBeVisible();

  // A new address at the provider arrives with the next sign-in.
  await button(page, 'Sign out').click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await page.goto('/settings');
  await signInThroughProvider(page, subject, `new-${subject}@${allowedDomain}`);
  await expect(rowOf(page, 'Email')).toContainText(`new-${subject}@${allowedDomain}`);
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
