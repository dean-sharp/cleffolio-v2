import type { Page } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';
import {
  backgrounds,
  capture,
  expectBundledFonts,
  expectLogo,
  layouts,
  overflowOf,
} from './support/layouts.ts';
import { addPerson, inDays, newPassword, signIn, withDatabase } from './support/people.ts';
import { expect, test } from './support/test.ts';

/** Not this computer's own name, so the browser treats it like any other address without HTTPS. */
const plainHttpHost = 'cleffolio.test';

test.use({
  baseURL: builtAppUrl,
  storageState: { cookies: [], origins: [] },
  launchOptions: { args: [`--host-resolver-rules=MAP ${plainHttpHost} 127.0.0.1`] },
});

const titleOf = (page: Page) => page.getByRole('heading', { level: 1 });
const passwordField = (page: Page) => page.getByLabel('Password', { exact: true });

/** Answers in place of the server, for a state that it can't be in at the moment. */
async function pretend(page: Page, path: string, status: number, json: object): Promise<void> {
  await page.route(`**/api/v1/${path}`, (route) => route.fulfill({ status, json }));
}

const options = { needsSetup: false, requiresHttps: true, provider: null };

test('a signed-out visitor signs in and gets the page they asked for', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/practice?month=2026-12');
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page).toHaveTitle('Sign in · Cleffolio');
  await signIn(page, person.username.toUpperCase(), person.password);
  await expect(titleOf(page)).toHaveText('Practice');
  await expect(page).toHaveURL('/practice?month=2026-12');
  await page.reload();
  await expect(titleOf(page)).toHaveText('Practice');
});

test('after getting in, focus moves to the page, which is named after its title', async ({
  page,
}) => {
  const person = await addPerson({ status: 'pending' });
  const main = page.getByRole('main');
  await page.goto('/');
  await expect(main).toBeFocused();
  await expect(main).toHaveAccessibleName('Sign in');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Nearly there');
  await expect(main).toBeFocused();
  await expect(main).toHaveAccessibleName('Nearly there');

  await withDatabase((database) => database.users.update(person.id, { status: 'active' }));
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(titleOf(page)).toHaveText('My library');
  await expect(main).toBeFocused();
  await expect(main).toHaveAccessibleName('My library');

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('My library');
  await expect(main).toBeFocused();

  // Someone who was signed in already starts at the top, with the menu.
  await page.reload();
  await expect(titleOf(page)).toHaveText('My library');
  await expect(main).not.toBeFocused();
});

test('signing out ends the session', async ({ page, context }) => {
  const person = await addPerson();
  await page.goto('/settings');
  await signIn(page, person.username, person.password);
  const cookies = await context.cookies();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('You have been signed out')).toHaveCount(0);

  await context.addCookies(cookies);
  await page.reload();
  await expect(titleOf(page)).toHaveText('Sign in');
});

test('a failed sign-out says so and stays in the app', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/settings');
  await signIn(page, person.username, person.password);
  await page.route('**/api/v1/auth/sign-out', (route) => route.abort());
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('alert')).toContainText('Cleffolio can’t be reached');
  await expect(titleOf(page)).toHaveText('Settings');
});

test('“Keep me signed in” is ticked, and decides whether the cookie outlives the browser', async ({
  page,
  context,
}) => {
  const person = await addPerson();
  const expiry = async () => (await context.cookies())[0]?.expires;
  await page.goto('/settings');
  await expect(page.getByRole('checkbox', { name: 'Keep me signed in' })).toBeChecked();
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Settings');
  expect(await expiry()).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('checkbox', { name: 'Keep me signed in' }).uncheck();
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('My library');
  expect(await expiry()).toBe(-1);
});

test('the provider button shows only for a provider, and follows the box', async ({ page }) => {
  await pretend(page, 'auth/options', 200, options);
  await page.goto('/');
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('link', { name: /Continue with/ })).toHaveCount(0);

  await pretend(page, 'auth/options', 200, { ...options, provider: { name: 'Our house' } });
  await page.reload();
  const provider = page.getByRole('link', { name: 'Continue with Our house' });
  await expect(provider).toHaveAttribute('href', /keepSignedIn=true&returnTo=%2F$/);
  await page.getByRole('checkbox', { name: 'Keep me signed in' }).uncheck();
  await expect(provider).toHaveAttribute('href', /keepSignedIn=false&returnTo=%2F$/);
});

test('a temporary password has to be replaced before anything else', async ({ page }) => {
  const person = await addPerson({
    mustChangePassword: true,
    temporaryPasswordExpiresAt: inDays(7),
  });
  const own = newPassword();
  await page.goto('/books');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Choose your own password');
  for (const path of ['/', '/settings', '/books']) {
    await page.goto(path);
    await expect(titleOf(page)).toHaveText('Choose your own password');
    await expect(page.getByRole('navigation')).toHaveCount(0);
  }

  const change = page.getByRole('button', { name: 'Change password' });
  const temporary = page.getByLabel('Temporary password');
  const fillNew = async (text: string) => {
    await page.getByLabel('New password', { exact: true }).fill(text);
    await page.getByLabel('Repeat new password').fill(text);
  };
  await temporary.fill('not it');
  await fillNew(own);
  await change.click();
  await expect(temporary).toHaveAccessibleDescription('This isn’t your temporary password');
  await temporary.fill(person.password);
  await fillNew(person.password);
  await change.click();
  await expect(page.getByLabel('New password', { exact: true })).toHaveAccessibleDescription(
    /Choose one that is different/,
  );
  await fillNew(own);
  await change.click();
  await expect(titleOf(page)).toHaveText('Books');

  await page.goto('/settings');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, person.username, own);
  await expect(titleOf(page)).toHaveText('My library');
});

test('the requirements update while typing, and the button waits for all of them', async ({
  page,
}) => {
  await pretend(page, 'auth/options', 200, { ...options, needsSetup: true });
  await page.goto('/');
  const create = page.getByRole('button', { name: 'Create admin account' });
  const repeat = page.getByLabel('Repeat password');
  const needed = page.getByRole('listitem').filter({ hasText: 'Needed' });
  await expect(needed).toHaveCount(5);

  for (const [text, left] of [
    ['a', ['12 characters', 'capital', 'number', 'symbol']],
    ['aB', ['12 characters', 'number', 'symbol']],
    ['aB3', ['12 characters', 'symbol']],
    ['aB3 ', ['12 characters']],
    ['aB3 aB3 aB3 ', []],
    [`aB3 ${'a'.repeat(125)}`, ['128 characters or fewer']],
  ] as const) {
    await passwordField(page).fill(text);
    await repeat.fill(text);
    await expect(needed).toHaveCount(left.length);
    for (const [index, words] of left.entries()) {
      await expect(needed.nth(index)).toContainText(words);
    }
    await expect(create).toBeEnabled({ enabled: left.length === 0 });
  }

  await passwordField(page).fill('aB3 aB3 aB3 ');
  await repeat.fill('aB3 aB3');
  await expect(create).toBeDisabled();
  await expect(repeat).toHaveAttribute('aria-invalid', 'false');
  await repeat.blur();
  await expect(repeat).toHaveAccessibleDescription('The two passwords are different');
  await repeat.fill('aB3 aB3 aB3 ');
  await expect(create).toBeEnabled();
});

test('setup that someone else has just finished leads to sign-in', async ({ page }) => {
  await page.route(
    '**/api/v1/auth/options',
    (route) => route.fulfill({ json: { ...options, needsSetup: true } }),
    { times: 1 },
  );
  await page.goto('/');
  await page.getByRole('textbox', { name: 'Username' }).fill('second-admin');
  const password = newPassword();
  await passwordField(page).fill(password);
  await page.getByLabel('Repeat password').fill(password);
  await page.getByRole('button', { name: 'Create admin account' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('status')).toContainText('Cleffolio is already set up');
});

test('a pending user waits until an admin approves them', async ({ page }) => {
  const email = `${newPassword().slice(0, 8)}@example.com`;
  const person = await addPerson({ status: 'pending', email });
  await page.goto('/practice');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Nearly there');
  await expect(page.getByText(`You signed in as ${email}.`)).toBeVisible();

  const check = page.getByRole('button', { name: 'Check again' });
  await check.click();
  await expect(page.getByRole('status')).toContainText('Not approved yet');
  await page.route('**/api/v1/me', (route) => route.abort(), { times: 1 });
  await check.click();
  await expect(page.getByRole('alert')).toContainText('Cleffolio can’t be reached');

  await withDatabase((database) => database.users.update(person.id, { status: 'active' }));
  await check.click();
  await expect(titleOf(page)).toHaveText('Practice');
});

test('a pending user can use a different account', async ({ page, context }) => {
  const person = await addPerson({ status: 'pending' });
  await page.goto('/');
  await signIn(page, person.username, person.password);
  await page.getByRole('button', { name: 'Use a different account' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  expect(await context.cookies()).toEqual([]);
});

test('wrong details, then too many attempts, each have a message', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/');
  const alert = page.getByRole('alert');
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await signIn(page, person.username, 'not it');
    await expect(alert).toContainText('The username or password is wrong');
    await expect(passwordField(page)).toBeFocused();
    await expect(passwordField(page)).toHaveValue('');
  }
  await signIn(page, person.username, person.password);
  await expect(alert).toContainText('Too many failed attempts');
  await expect(alert).toContainText('15 minutes');
});

test('an empty form is not sent', async ({ page }) => {
  let sent = 0;
  await page.route('**/api/v1/auth/sign-in', (route) => {
    sent += 1;
    return route.abort();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const username = page.getByRole('textbox', { name: 'Username' });
  await expect(username).toBeFocused();
  await expect(username).toHaveAccessibleDescription('Enter your username');
  await signIn(page, 'anna', '');
  await expect(passwordField(page)).toBeFocused();
  await expect(passwordField(page)).toHaveAccessibleDescription('Enter your password');
  expect(sent).toBe(0);
});

test('an expired temporary password has a message', async ({ page }) => {
  const person = await addPerson({
    mustChangePassword: true,
    temporaryPasswordExpiresAt: inDays(-1),
  });
  await page.goto('/');
  await signIn(page, person.username, person.password);
  await expect(page.getByRole('alert')).toContainText('Your temporary password has expired');
});

test('a server that can’t be reached has a message, and trying again works', async ({ page }) => {
  const person = await addPerson();
  const main = page.getByRole('main');
  const { promise: answered, resolve: answer } = Promise.withResolvers<undefined>();
  await page.route(
    '**/api/v1/me',
    async (route) => {
      await answered;
      await route.abort();
    },
    { times: 1 },
  );
  await page.goto('/practice');
  await expect(main.getByRole('status')).toHaveText('Loading…');
  await expect(titleOf(page)).toHaveText('Loading');
  await expect(page).toHaveTitle('Loading · Cleffolio');
  answer(undefined);
  await expect(titleOf(page)).toHaveText('Cleffolio can’t be reached');
  await expect(page).toHaveTitle('Cleffolio can’t be reached · Cleffolio');
  await expect(main).toBeFocused();
  await expect(main).toHaveAccessibleName('Cleffolio can’t be reached');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');

  await page.route(
    '**/api/v1/auth/sign-in',
    (route) => route.fulfill({ status: 502, body: '<h1>Bad Gateway</h1>' }),
    { times: 1 },
  );
  await signIn(page, person.username, person.password);
  await expect(page.getByRole('alert')).toContainText('Cleffolio can’t be reached');
  await expect(passwordField(page)).toHaveValue(person.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(titleOf(page)).toHaveText('Practice');
});

test('without HTTPS, sign-in and setup explain that it is needed', async ({ page }) => {
  const address = builtAppUrl.replace('127.0.0.1', plainHttpHost);
  await page.goto(address);
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('alert')).toContainText('A secure connection is needed');
  await expect(page.getByRole('textbox')).toHaveCount(0);

  await pretend(page, 'auth/options', 200, { ...options, needsSetup: true });
  await page.goto(address);
  await expect(titleOf(page)).toHaveText('Set up your library');
  await expect(page.getByRole('alert')).toContainText('A secure connection is needed');
  await expect(page.getByRole('textbox')).toHaveCount(0);

  // With ALLOW_HTTP on, the same address works.
  await pretend(page, 'auth/options', 200, { ...options, requiresHttps: false });
  await page.goto(address);
  await expect(page.getByRole('textbox', { name: 'Username' })).toBeVisible();
});

test('a browser that refuses the cookie is told so', async ({ page }) => {
  const person = await addPerson();
  // The server believes HTTP is allowed, but the browser still drops the `Secure` cookie.
  await pretend(page, 'auth/options', 200, { ...options, requiresHttps: false });
  await page.goto(builtAppUrl.replace('127.0.0.1', plainHttpHost));
  await signIn(page, person.username, person.password);
  await expect(page.getByRole('alert')).toContainText('didn’t keep you signed in');
});

for (const how of ['another page is opened', 'the app is looked at again'] as const) {
  test(`a session that has ended leads to sign-in when ${how}`, async ({ page }) => {
    const person = await addPerson();
    await page.goto('/');
    await signIn(page, person.username, person.password);
    await expect(titleOf(page)).toHaveText('My library');
    await withDatabase((database) => database.sessions.deleteForUser(person.id));

    if (how === 'another page is opened') await page.getByRole('link', { name: 'Books' }).click();
    else await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(titleOf(page)).toHaveText('Sign in');
    await expect(page.getByRole('status')).toContainText('You have been signed out');

    await signIn(page, person.username, person.password);
    await expect(titleOf(page)).toHaveText(
      how === 'another page is opened' ? 'Books' : 'My library',
    );
  });
}

test('losing the connection doesn’t take the page away', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('My library');
  await page.route('**/api/v1/me', (route) => route.abort());
  const failed = page.waitForEvent('requestfailed');
  await page.getByRole('link', { name: 'Books' }).click();
  await failed;
  await expect(titleOf(page)).toHaveText('Books');
});

test('signing in works by keyboard alone', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/');
  await expect(titleOf(page)).toHaveText('Sign in');
  // The page takes focus just after it appears, which would move someone already typing.
  await expect(page.getByRole('main')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.type(person.username);
  await page.keyboard.press('Tab');
  await page.keyboard.type(person.password);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await expect(page.getByRole('checkbox')).not.toBeChecked();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(titleOf(page)).toHaveText('My library');
});

const someone = {
  id: '00000000-0000-4000-8000-000000000001',
  username: 'sam',
  displayName: 'Sam',
  email: 'sam@example.com',
  role: 'user',
  status: 'active',
  signInMethods: ['password'],
  theme: 'device',
  mustChangePassword: false,
  passwordChangedAt: null,
};
const withProvider = { ...options, provider: { name: 'Google' } };
const nobody = { code: 'unauthenticated', message: 'Nobody is signed in' };

const screens = [
  { name: 'sign-in', title: 'Sign in', options: withProvider },
  {
    name: 'sign-in-problem',
    title: 'Sign in',
    path: '/?signInProblem=email_in_use',
    options: withProvider,
  },
  {
    name: 'first-run-setup',
    title: 'Set up your library',
    options: { ...withProvider, needsSetup: true },
  },
  { name: 'waiting-for-approval', title: 'Nearly there', me: { ...someone, status: 'pending' } },
  {
    name: 'change-password',
    title: 'Choose your own password',
    me: { ...someone, mustChangePassword: true },
  },
];

test('the screens before the app fit a window 320 px wide, with the whole logo', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const screen of screens) {
    await page.unrouteAll();
    await pretend(page, 'me', screen.me ? 200 : 401, screen.me ?? nobody);
    if (screen.options) await pretend(page, 'auth/options', 200, screen.options);
    await page.goto(screen.path ?? '/');
    await expect(titleOf(page)).toHaveText(screen.title);
    await expectLogo(page, 'light', 52);
    expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
  }
});

for (const { name: layout, use } of layouts) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`${layout}, ${colorScheme}`, () => {
      test.use({ ...use, colorScheme });

      test('a refused sign-in fits in the app', async ({ page }, testInfo) => {
        await pretend(page, 'me', 200, someone);
        await page.goto('/?signInProblem=email_in_use');
        await expect(titleOf(page)).toHaveText('My library');
        const alert = page.getByRole('alert');
        await expect(alert).toBeVisible();
        await expectBundledFonts(page);
        await capture(page, testInfo, `refused-while-signed-in-${layout}-${colorScheme}`);
        expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
        const dismiss = await alert.getByRole('button').boundingBox();
        expect(Math.min(dismiss?.width ?? 0, dismiss?.height ?? 0)).toBeGreaterThanOrEqual(44);
      });

      test('the screens before the app fit and are easy to tap', async ({ page }, testInfo) => {
        for (const screen of screens) {
          await page.unrouteAll();
          await pretend(page, 'me', screen.me ? 200 : 401, screen.me ?? nobody);
          if (screen.options) await pretend(page, 'auth/options', 200, screen.options);
          await page.goto(screen.path ?? '/');
          await expect(titleOf(page)).toHaveText(screen.title);
          await expect(page.locator('body')).toHaveCSS(
            'background-color',
            backgrounds[colorScheme],
          );
          await expectBundledFonts(page);
          await expectLogo(page, colorScheme, 52);
          if (screen.name === 'change-password') {
            await page.getByLabel('New password', { exact: true }).fill('aB3aB3aB3aB3');
            await page.getByLabel('Repeat new password').fill('something else');
          }
          await capture(page, testInfo, `${screen.name}-${layout}-${colorScheme}`, {
            fullPage: true,
          });
          expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
          const heights = await page
            .locator('button, a, .field-control, .checkbox')
            .evaluateAll((elements) =>
              elements.map((element) => element.getBoundingClientRect().height),
            );
          expect(heights.length).toBeGreaterThan(1);
          expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
        }
      });
    });
  }
}
