import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';
import { addPerson, signIn, withDatabase } from './support/people.ts';
import { allowedDomain, providerName } from './support/provider.ts';
import { expect, test } from './support/test.ts';

test.use({
  baseURL: builtAppUrl,
  storageState: { cookies: [], origins: [] },
  // The test provider's certificate is made for each run.
  ignoreHTTPSErrors: true,
});

const titleOf = (page: Page) => page.getByRole('heading', { level: 1 });

function newPerson(domain: string) {
  const id = randomUUID().slice(0, 8);
  return { subject: id, email: `someone-${id}@${domain}`, name: `Someone ${id}` };
}

async function goToProvider(page: Page): Promise<void> {
  await page.getByRole('link', { name: `Continue with ${providerName}` }).click();
  await expect(titleOf(page)).toHaveText('Test provider');
}

async function signInThroughProvider(
  page: Page,
  { subject, email, name }: ReturnType<typeof newPerson>,
): Promise<void> {
  await goToProvider(page);
  await page.getByLabel('Subject').fill(subject);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Name').fill(name);
  await page.getByRole('button', { name: 'Approve' }).click();
}

test('someone on the allowlist gets the page they asked for, and stays signed in', async ({
  page,
  context,
}) => {
  await page.goto('/practice?month=2026-12#top');
  await expect(titleOf(page)).toHaveText('Sign in');
  await signInThroughProvider(page, newPerson(allowedDomain));
  await expect(titleOf(page)).toHaveText('Practice');
  await expect(page).toHaveURL('/practice?month=2026-12#top');
  const [cookie, ...others] = await context.cookies(builtAppUrl);
  expect(others).toEqual([]);
  expect(cookie?.expires).toBeGreaterThan(Date.now() / 1000 + 29 * 86_400);
  await page.reload();
  await expect(titleOf(page)).toHaveText('Practice');
});

test('without “Keep me signed in”, the cookie ends with the browser', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('checkbox', { name: 'Keep me signed in' }).uncheck();
  await signInThroughProvider(page, newPerson(allowedDomain));
  await expect(titleOf(page)).toHaveText('My library');
  expect((await context.cookies(builtAppUrl)).map(({ expires }) => expires)).toEqual([-1]);
});

test('anyone else waits until an admin approves them', async ({ page }) => {
  const person = newPerson('elsewhere.example');
  await page.goto('/books');
  await signInThroughProvider(page, person);
  await expect(titleOf(page)).toHaveText('Nearly there');
  await expect(page.getByText(`You signed in as ${person.email}.`)).toBeVisible();
  const check = page.getByRole('button', { name: 'Check again' });
  await check.click();
  await expect(page.getByRole('status')).toContainText('Not approved yet');

  await withDatabase(async (database) => {
    const user = await database.users.findByUsername(person.email.split('@')[0] ?? '');
    await database.users.update(user?.id ?? '', { status: 'active' });
  });
  await check.click();
  await expect(titleOf(page)).toHaveText('Books');
});

test('someone who cancels is told so once, and can try again', async ({ page }) => {
  await page.goto('/practice?month=2026-12');
  await goToProvider(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('alert')).toContainText('Signing in was cancelled');
  await expect(page).toHaveURL('/practice?month=2026-12');
  await page.reload();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await signInThroughProvider(page, newPerson(allowedDomain));
  await expect(page).toHaveURL('/practice?month=2026-12');
  await expect(titleOf(page)).toHaveText('Practice');
});

test('someone whose address has an account is told to use its password, and can', async ({
  page,
}) => {
  const provided = newPerson(allowedDomain);
  const person = await addPerson({ email: provided.email });
  await page.goto('/books');
  await signInThroughProvider(page, provided);
  await expect(titleOf(page)).toHaveText('Sign in');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Your email address already has an account');
  await expect(alert).toContainText('Sign in with that account’s username and password');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Books');
});

test('someone whose account is disabled is told so', async ({ page }) => {
  const person = newPerson(allowedDomain);
  await page.goto('/settings');
  await signInThroughProvider(page, person);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await withDatabase(async (database) => {
    const user = await database.users.findByUsername(person.email.split('@')[0] ?? '');
    await database.users.update(user?.id ?? '', { status: 'disabled' });
  });
  await signInThroughProvider(page, person);
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('alert')).toContainText('Your account is turned off');
});

test('someone who is refused while this browser is signed in is told, and who they still are', async ({
  page,
  context,
}) => {
  const person = await addPerson({ displayName: 'Anna Berg' });
  await page.goto('/practice?month=2026-12');
  await expect(titleOf(page)).toHaveText('Sign in');
  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await signIn(otherTab, person.username, person.password);
  await expect(titleOf(otherTab)).toHaveText('My library');

  await goToProvider(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(titleOf(page)).toHaveText('Practice');
  await expect(page).toHaveURL('/practice?month=2026-12');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Signing in was cancelled');
  await expect(alert).toContainText('You’re still signed in as Anna Berg. To try again, sign out');
  await alert.getByRole('button', { name: /^Dismiss/ }).click();
  await expect(alert).toHaveCount(0);

  // It isn't for the next person.
  await page.goto('/settings?signInProblem=account_disabled');
  await expect(alert).toContainText('Your account is turned off');
  await expect(alert).toContainText('Ask your admin to turn it on again');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('My library');
  await expect(alert).toHaveCount(0);
});

test('someone already signed in to the account with their address is told how to sign in', async ({
  page,
  context,
}) => {
  const provided = newPerson(allowedDomain);
  const person = await addPerson({ email: provided.email, displayName: 'Anna Berg' });
  await page.goto('/');
  await expect(titleOf(page)).toHaveText('Sign in');
  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await signIn(otherTab, person.username, person.password);
  await expect(titleOf(otherTab)).toHaveText('My library');

  await signInThroughProvider(page, provided);
  await expect(titleOf(page)).toHaveText('My library');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Your email address already has an account');
  await expect(alert).toContainText(
    'You’re still signed in as Anna Berg. If that isn’t the account with your email address, sign out, then sign in with that account’s username and password.',
  );
});

test('the message goes when someone else signs in from another tab', async ({ page, context }) => {
  const anna = await addPerson({ displayName: 'Anna Berg' });
  const ben = await addPerson({ displayName: 'Ben Other' });
  await page.goto('/');
  await signIn(page, anna.username, anna.password);
  await expect(titleOf(page)).toHaveText('My library');
  await page.goto('/?signInProblem=provider_cancelled');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Anna Berg');
  const lookAgain = async () => {
    const answered = page.waitForResponse('**/api/v1/me');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await answered;
  };
  await lookAgain();
  await expect(alert).toContainText('Anna Berg');

  const otherTab = await context.newPage();
  await otherTab.goto('/settings');
  await otherTab.getByRole('button', { name: 'Sign out' }).click();
  await signIn(otherTab, ben.username, ben.password);
  await expect(titleOf(otherTab)).toHaveText('My library');
  await lookAgain();
  await expect(alert).toHaveCount(0);
  await expect(titleOf(page)).toHaveText('My library');
});

test('someone waiting, or with a temporary password, is told as well', async ({ page }) => {
  for (const [values, title] of [
    [{ status: 'pending' }, 'Nearly there'],
    [{ mustChangePassword: true }, 'Choose your own password'],
  ] as const) {
    const person = await addPerson(values);
    await page.goto('/');
    await signIn(page, person.username, person.password);
    await expect(titleOf(page)).toHaveText(title);
    await page.goto('/?signInProblem=email_in_use');
    await expect(titleOf(page)).toHaveText(title);
    await expect(page.getByRole('alert')).toContainText('already has an account');
    await page.context().clearCookies();
  }
});

test('an address on another site is not followed', async ({ page }) => {
  await page.goto('/');
  const link = page.getByRole('link', { name: `Continue with ${providerName}` });
  await link.evaluate((element: HTMLAnchorElement) => {
    element.href = element.href.replace(/returnTo=.*/, 'returnTo=https%3A%2F%2Fevil.example%2F');
  });
  await signInThroughProvider(page, newPerson(allowedDomain));
  await expect(titleOf(page)).toHaveText('My library');
  await expect(page).toHaveURL('/');
});

test('a problem while there are no users shows on the setup screen', async ({ page }) => {
  await page.route('**/api/v1/auth/options', (route) =>
    route.fulfill({
      json: { needsSetup: true, requiresHttps: true, provider: { name: providerName } },
    }),
  );
  await page.goto('/');
  await goToProvider(page);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(titleOf(page)).toHaveText('Set up your library');
  await expect(page.getByRole('alert')).toContainText('Signing in was cancelled');
});
