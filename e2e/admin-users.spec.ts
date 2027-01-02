import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { builtAppUrl } from './support/built-app.ts';
import { backgrounds, capture, layouts, overflowOf } from './support/layouts.ts';
import { addPerson, newPassword, signIn, withDatabase } from './support/people.ts';
import { providerName } from './support/provider.ts';
import { expect, test } from './support/test.ts';

test.use({ baseURL: builtAppUrl, storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: 'parallel' });

const titleOf = (page: Page) => page.getByRole('heading', { level: 1 });
const dialogOf = (page: Page) => page.getByRole('dialog');
const rowOf = (page: Page, username: string) => page.getByRole('row').filter({ hasText: username });
const waitingFor = (page: Page, username: string) =>
  page.getByRole('list', { name: 'Waiting for approval' }).getByRole('listitem').filter({
    hasText: username,
  });

/** Signs in as an admin of this test's own, because other tests run at the same time. */
async function openUsers(page: Page) {
  const admin = await addPerson({ role: 'admin' });
  await page.goto('/admin');
  await signIn(page, admin.username, admin.password);
  await expect(page.getByRole('table')).toBeVisible();
  return admin;
}

async function manage(page: Page, username: string): Promise<void> {
  await page.getByRole('button', { name: `Manage ${username}`, exact: true }).click();
  await expect(dialogOf(page)).toBeVisible();
}

/** Someone whose only way of signing in is the provider. */
async function addProviderPerson(status: 'active' | 'pending') {
  const username = `provided-${randomUUID().slice(0, 8)}`;
  const added = await withDatabase((database) =>
    database.users.create(
      { username, email: `${username}@example.com`, role: 'user', status, passwordHash: null },
      { issuer: 'https://provider.example', subject: username },
    ),
  );
  if (!added.ok) throw new Error(added.error);
  return { id: added.user.id, username };
}

test('someone who isn’t an admin can’t tell that there are admin pages', async ({ page }) => {
  const person = await addPerson();
  await page.goto('/admin');
  await signIn(page, person.username, person.password);
  await expect(titleOf(page)).toHaveText('Page not found');
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
  await page.goto('/more');
  await expect(titleOf(page)).toHaveText('More');
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
});

for (const { name: layout, use } of layouts) {
  test.describe(layout, () => {
    test.use(use);

    test('an admin adds, disables, enables and deletes a user by keyboard', async ({
      page,
      browser,
    }) => {
      await openUsers(page);
      const username = `new-${randomUUID().slice(0, 8)}`;
      const password = newPassword();
      const press = async (name: string) => {
        await page.getByRole('button', { name, exact: true }).focus();
        await page.keyboard.press('Enter');
      };

      await press('Add user');
      const dialog = dialogOf(page);
      await expect(dialog.getByRole('textbox', { name: 'Username' })).toBeFocused();
      const add = dialog.getByRole('button', { name: 'Add user' });
      await expect(add).toBeDisabled();
      await page.keyboard.type('a!');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      await expect(
        dialog.getByRole('textbox', { name: 'Temporary password' }),
      ).toHaveAccessibleDescription(
        /They choose their own when they first sign in.*At least 12 characters/,
      );
      await page.keyboard.type(password);
      await expect(add).toBeEnabled();
      await page.keyboard.press('Enter');
      const name = dialog.getByRole('textbox', { name: 'Username' });
      await expect(name).toBeFocused();
      await expect(name).toHaveAccessibleDescription('Must be at least 3 characters');
      await name.fill('first-admin');
      await page.keyboard.press('Enter');
      await expect(name).toHaveAccessibleDescription('Another user has this username');
      await name.fill(username);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toContainText(`${username} has been added`);
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Add user' })).toBeFocused();
      await expect(rowOf(page, username)).toContainText('User');
      await expect(rowOf(page, username)).toContainText('Password');

      const theirs = await browser.newPage({ baseURL: builtAppUrl });
      await theirs.goto('/');
      await signIn(theirs, username, password);
      await expect(titleOf(theirs)).toHaveText('Choose your own password');

      await press(`Manage ${username}`);
      await dialog.getByRole('radio', { name: 'User' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(dialog.getByRole('radio', { name: 'Admin' })).toBeChecked();
      await press('Disable');
      await expect(dialog).toContainText('Disabled, so can’t sign in');
      await expect(dialog.getByRole('button', { name: 'Enable' })).toBeFocused();
      await theirs.reload();
      await expect(titleOf(theirs)).toHaveText('Sign in');
      await theirs.close();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(rowOf(page, username)).toContainText('Disabled');
      await expect(rowOf(page, username)).toContainText('Admin');

      await press(`Manage ${username}`);
      await press('Enable');
      await expect(dialog).toContainText('Can sign in');

      const remove = dialog.getByRole('button', { name: 'Delete user' });
      await expect(dialog).toContainText('permanently');
      await expect(dialog).toContainText('It can’t be undone.');
      await expect(remove).toBeDisabled();
      const confirm = dialog.getByRole('textbox', { name: `Type ${username} to confirm` });
      await confirm.fill(username.slice(0, -1));
      await page.keyboard.press('Enter');
      await expect(remove).toBeDisabled();
      await confirm.fill(username);
      await page.keyboard.press('Enter');
      await expect(page.getByRole('status')).toContainText(`${username} has been deleted`);
      await expect(rowOf(page, username)).toHaveCount(0);
      await expect(page.getByRole('main')).toBeFocused();
    });

    for (const colorScheme of ['light', 'dark'] as const) {
      test.describe(colorScheme, () => {
        test.use({ colorScheme });

        test('the screens fit and are easy to tap', async ({ page }, testInfo) => {
          const common = {
            email: null,
            role: 'user',
            status: 'active',
            createdAt: '2026-12-29T12:00:00.000Z',
          };
          const users = [
            ['alex', 'Alex', { role: 'admin', signInMethods: ['password', 'provider'] }],
            ['anna', 'Anna', { signInMethods: ['provider'] }],
            ['tom', 'Tom', { signInMethods: ['password'] }],
            ['kim', 'Kim', { signInMethods: ['password'], status: 'disabled' }],
            [
              'sam',
              'Sam',
              { signInMethods: ['provider'], status: 'pending', email: 'sam@example.com' },
            ],
          ].map(([username, displayName, values], index) => ({
            ...common,
            id: `00000000-0000-4000-8000-00000000000${String(index)}`,
            username,
            displayName,
            ...(values as object),
          }));
          const answers = {
            me: {
              ...users[0],
              theme: 'device',
              mustChangePassword: false,
              passwordChangedAt: null,
            },
            'auth/options': {
              needsSetup: false,
              requiresHttps: false,
              provider: { name: 'Google' },
            },
            'admin/users?*': { items: users, total: users.length },
          };
          for (const [path, json] of Object.entries(answers)) {
            await page.route(`**/api/v1/${path}`, (route) => route.fulfill({ json }));
          }
          const check = async (name: string) => {
            await capture(page, testInfo, `${name}-${layout}-${colorScheme}`);
            expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
            const sizes = await page
              .locator('main :is(button, a, .field-control, .segment):visible')
              .evaluateAll((elements) =>
                elements.map((element) => {
                  const { width, height } = element.getBoundingClientRect();
                  return Math.min(width, height);
                }),
              );
            expect(sizes.length).toBeGreaterThan(4);
            expect(Math.min(...sizes)).toBeGreaterThanOrEqual(44);
          };

          await page.goto('/admin');
          await expect(waitingFor(page, 'sam')).toContainText(
            'Signed in with Google as sam@example.com',
          );
          await expect(rowOf(page, 'alex')).toContainText('Password and Google');
          await expect(page.locator('body')).toHaveCSS(
            'background-color',
            backgrounds[colorScheme],
          );
          await check('admin-users');
          await page.getByRole('button', { name: 'Add user' }).click();
          await check('add-a-user');
          await page.keyboard.press('Escape');
          await manage(page, 'Tom');
          await check('manage-a-user');
          await page.keyboard.press('Escape');
          await manage(page, 'Anna');
          await page.getByRole('button', { name: 'Reset password' }).click();
          await expect(dialogOf(page)).toContainText(
            'Anna signs in through a provider. A password replaces that',
          );
          await check('reset-a-password');
        });
      });
    }
  });
}

/** The words in the table that are split over two lines. */
const splitWordsOf = (page: Page) =>
  page.getByRole('table').evaluate((table) => {
    const split = new Set<string>();
    const walker = document.createTreeWalker(table, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { currentNode: node } = walker;
      for (const { 0: word, index } of (node.textContent ?? '').matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        if (new Set([...range.getClientRects()].map(({ top }) => top)).size > 1) split.add(word);
      }
    }
    return [...split];
  });

for (const width of [320, 448, 600, 800, 1280]) {
  test(`long names don’t split the words beside them at ${String(width)} px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 800 });
    const unbroken = 'W'.repeat(50);
    for (const { displayName, providerName, maySplit } of [
      {
        displayName: 'Maximilian Alexander Bartholomew Featherstonehaugh',
        providerName: 'Google',
        maySplit: [],
      },
      { displayName: unbroken, providerName: 'Google', maySplit: [unbroken] },
      { displayName: 'Anna', providerName: unbroken, maySplit: [unbroken] },
      { displayName: unbroken, providerName: unbroken, maySplit: [unbroken] },
    ]) {
      const admin = {
        id: '00000000-0000-4000-8000-000000000001',
        username: 'alex',
        displayName: 'Alex',
        email: null,
        role: 'admin',
        status: 'active',
        signInMethods: ['password', 'provider'],
        createdAt: '2026-12-29T12:00:00.000Z',
      };
      const person = {
        ...admin,
        id: '00000000-0000-4000-8000-000000000002',
        username: 'someone',
        displayName,
        role: 'user',
        status: 'disabled',
      };
      const answers = {
        me: { ...admin, theme: 'device', mustChangePassword: false, passwordChangedAt: null },
        'auth/options': {
          needsSetup: false,
          requiresHttps: false,
          provider: { name: providerName },
        },
        'admin/users?*': { items: [admin, person], total: 2 },
      };
      await page.unrouteAll();
      for (const [path, json] of Object.entries(answers)) {
        await page.route(`**/api/v1/${path}`, (route) => route.fulfill({ json }));
      }
      await page.goto('/admin');
      await expect(rowOf(page, 'someone')).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await capture(page, testInfo, `long-names-${displayName}-${providerName}-${String(width)}`);
      const split = await splitWordsOf(page);
      expect(split.filter((word) => !maySplit.includes(word))).toEqual([]);
      expect(await overflowOf(page.locator('html'))).toBeLessThanOrEqual(0);
    }
  });
}

test('a pending user is approved, and another is declined after a warning', async ({ page }) => {
  const [welcome, unwelcome] = [
    await addProviderPerson('pending'),
    await addProviderPerson('pending'),
  ];
  await openUsers(page);
  await expect(rowOf(page, welcome.username)).toHaveCount(0);
  await expect(waitingFor(page, welcome.username)).toContainText(`${welcome.username}@example.com`);

  await page.getByRole('button', { name: `Approve ${welcome.username}` }).click();
  await expect(page.getByRole('status')).toContainText('can now use Cleffolio');
  await expect(rowOf(page, welcome.username)).toBeVisible();

  const decline = page.getByRole('button', { name: `Decline ${unwelcome.username}` });
  await decline.click();
  await expect(dialogOf(page)).toContainText('permanently deletes');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(decline).toBeFocused();
  await decline.click();
  await dialogOf(page).getByRole('button', { name: 'Decline' }).click();
  await expect(page.getByRole('status')).toContainText('was declined');
  await expect(waitingFor(page, unwelcome.username)).toHaveCount(0);
  expect(await withDatabase((database) => database.users.find(unwelcome.id))).toBeUndefined();
});

test('resetting a password warns that it replaces the provider, and works', async ({
  page,
  browser,
}) => {
  const provided = await addProviderPerson('active');
  const person = await addPerson();
  await openUsers(page);

  await manage(page, person.username);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(dialogOf(page)).toContainText('signs them out everywhere');
  await expect(dialogOf(page)).not.toContainText('replaces');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialogOf(page)).toContainText('Access');
  await page.keyboard.press('Escape');

  await manage(page, provided.username);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await expect(dialogOf(page)).toContainText('the provider will no longer open their account');
  // The one that is set up now may not be the one they use.
  await expect(dialogOf(page)).not.toContainText(providerName);
  await expect(dialogOf(page)).toContainText(`their username, ${provided.username},`);
  const password = newPassword();
  await page.getByRole('textbox', { name: 'Temporary password' }).fill(password);
  await dialogOf(page).getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('status')).toContainText('has a temporary password');
  await expect(
    rowOf(page, provided.username).getByRole('cell', { name: 'Password', exact: true }),
  ).toBeVisible();

  const theirs = await browser.newPage({ baseURL: builtAppUrl });
  await theirs.goto('/');
  await signIn(theirs, provided.username, password);
  await expect(titleOf(theirs)).toHaveText('Choose your own password');
  await theirs.close();
});

test('what the server refuses is explained, and nothing seems to have changed', async ({
  page,
}) => {
  const person = await addPerson({ role: 'admin' });
  await openUsers(page);
  await page.route(`**/api/v1/admin/users/${person.id}**`, (route) =>
    route.fulfill({ status: 409, json: { code: 'last_admin', message: 'Not for the screen' } }),
  );
  await manage(page, person.username);
  const alert = dialogOf(page).getByRole('alert');
  const refusals = [
    () => dialogOf(page).getByText('User', { exact: true }).click(),
    () => page.getByRole('button', { name: 'Disable' }).click(),
    async () => {
      await page.getByRole('textbox').fill(person.username);
      await page.getByRole('button', { name: 'Delete user' }).click();
    },
  ];
  for (const refused of refusals) {
    await refused();
    await expect(alert).toContainText('This is the last active admin');
    await expect(alert).toContainText('Make someone else an admin first');
    await expect(dialogOf(page).getByRole('radio', { name: 'Admin' })).toBeChecked();
    await expect(dialogOf(page)).toContainText('Can sign in');
    // So that the next refusal has to show it again.
    await page.keyboard.press('Escape');
    await manage(page, person.username);
    await expect(alert).toHaveCount(0);
  }
});

for (const { name, open, confirm } of [
  {
    name: 'gives up the role',
    open: (page: Page) => dialogOf(page).getByText('User', { exact: true }).click(),
    confirm: 'Stop being an admin',
  },
  {
    name: 'disables themselves',
    open: (page: Page) => page.getByRole('button', { name: 'Disable' }).click(),
    confirm: 'Disable my account',
  },
]) {
  test(`a last admin who ${name} is told why that is refused`, async ({ page }) => {
    const admin = await openUsers(page);
    // In place of the server, where the admins of other tests are active too.
    await page.route(`**/api/v1/admin/users/${admin.id}**`, (route) =>
      route.fulfill({ status: 409, json: { code: 'last_admin', message: 'Not for the screen' } }),
    );
    await manage(page, admin.username);
    await open(page);
    await page.getByRole('button', { name: confirm }).click();
    await expect(dialogOf(page).getByRole('alert')).toContainText('This is the last active admin');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialogOf(page).getByRole('radio', { name: 'Admin' })).toBeChecked();
    await expect(dialogOf(page)).toContainText('Can sign in');
  });
}

/** Holds back the answer to a request until the test lets it go. */
async function holdBack(page: Page, path: string, status: number, json: object) {
  const answer = Promise.withResolvers<undefined>();
  const asked = Promise.withResolvers<undefined>();
  await page.route(`**/api/v1/admin/users/${path}`, async (route) => {
    asked.resolve(undefined);
    await answer.promise;
    await route.fulfill({ status, json });
  });
  return {
    asked: asked.promise,
    letGo: () => {
      answer.resolve(undefined);
    },
  };
}

const lastAdmin = { code: 'last_admin', message: 'Not for the screen' };

for (const { name, path, send, closeWith } of [
  {
    name: 'disabling',
    path: '/disable',
    send: (page: Page) => page.getByRole('button', { name: 'Disable' }).click(),
    closeWith: 'Close',
  },
  {
    name: 'deleting',
    path: '',
    send: async (page: Page, username: string) => {
      await page.getByRole('textbox').fill(username);
      await page.getByRole('button', { name: 'Delete user' }).click();
    },
    closeWith: 'Close',
  },
  {
    name: 'resetting a password',
    path: '/reset-password',
    send: async (page: Page) => {
      await page.getByRole('button', { name: 'Reset password' }).click();
      await page.getByRole('textbox').fill(newPassword());
      await dialogOf(page).getByRole('button', { name: 'Reset password' }).click();
    },
    closeWith: 'Cancel',
  },
]) {
  test(`the dialog stays open while ${name} is under way, and shows the answer`, async ({
    page,
  }) => {
    const person = await addPerson();
    await openUsers(page);
    const held = await holdBack(page, `${person.id}${path}`, 409, lastAdmin);
    await manage(page, person.username);
    await send(page, person.username);
    await held.asked;
    await expect(page.getByRole('button', { name: closeWith })).toBeDisabled();
    // A browser may close a dialog by itself when Escape is pressed again.
    for (let press = 1; press <= 3; press += 1) await page.keyboard.press('Escape');
    await expect(dialogOf(page)).toBeVisible();
    await expect(dialogOf(page)).toContainText(person.username);
    held.letGo();
    await expect(dialogOf(page).getByRole('alert')).toContainText('This is the last active admin');
    await page.getByRole('button', { name: closeWith }).click();
    await page.keyboard.press('Escape');
    await expect(dialogOf(page)).toHaveCount(0);
  });
}

test('a user who was deleted before their password was reset makes way for a message', async ({
  page,
}) => {
  const person = await addPerson();
  await openUsers(page);
  await manage(page, person.username);
  await page.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('textbox').fill(newPassword());
  await withDatabase((database) => database.users.delete(person.id));
  await dialogOf(page).getByRole('button', { name: 'Reset password' }).click();
  await expect(page.getByRole('alert')).toContainText('This user no longer exists');
  await expect(page.getByRole('alert')).toContainText(`This is about ${person.username}.`);
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(rowOf(page, person.username)).toHaveCount(0);
});

test('while one action is under way, nothing else can be pressed for that user', async ({
  page,
}) => {
  const person = await addPerson();
  await openUsers(page);
  const held = await holdBack(page, `${person.id}/disable`, 409, lastAdmin);
  await manage(page, person.username);
  await page.getByRole('textbox').fill(person.username);
  await page.getByRole('button', { name: 'Disable' }).click();
  await held.asked;
  await expect(page.getByRole('button', { name: 'Disabling…' })).toBeFocused();
  const others = [
    dialogOf(page).getByRole('radio', { name: 'Admin' }),
    page.getByRole('button', { name: 'Reset password' }),
    page.getByRole('button', { name: 'Delete user' }),
  ];
  for (const control of others) await expect(control).toBeDisabled();
  held.letGo();
  await expect(dialogOf(page).getByRole('alert')).toBeVisible();
  for (const control of others) await expect(control).toBeEnabled();
});

test('two users can be approved at the same time', async ({ page }) => {
  const [slow, quick] = [await addProviderPerson('pending'), await addProviderPerson('pending')];
  await openUsers(page);
  const held = await holdBack(page, `${slow.id}/approve`, 500, {
    code: 'internal_error',
    message: 'Not for the screen',
  });
  await page.getByRole('button', { name: `Approve ${slow.username}` }).click();
  await held.asked;
  await expect(page.getByRole('button', { name: `Decline ${slow.username}` })).toBeDisabled();
  await page.getByRole('button', { name: `Approve ${quick.username}` }).click();
  await expect(rowOf(page, quick.username)).toBeVisible();
  held.letGo();
  await expect(page.getByRole('alert')).toContainText(slow.username);
  await expect(waitingFor(page, slow.username)).toBeVisible();
});

test('a refusal is never shown against another user', async ({ page }) => {
  const waiting = await addProviderPerson('pending');
  const person = await addPerson();
  await openUsers(page);
  const held = await holdBack(page, `${waiting.id}/approve`, 500, {
    code: 'internal_error',
    message: 'Not for the screen',
  });
  await page.getByRole('button', { name: `Approve ${waiting.username}` }).click();
  await held.asked;
  await manage(page, person.username);
  const typed = page.getByRole('textbox');
  await typed.fill('half a name');
  held.letGo();
  // Behind the dialog, so it isn't in the accessibility tree yet.
  await expect(page.locator('main [role=alert]')).toContainText(waiting.username);
  await expect(dialogOf(page).getByRole('alert')).toHaveCount(0);
  await expect(typed).toHaveValue('half a name');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('alert')).toContainText(`This is about ${waiting.username}.`);
});

test('on a short screen, a refusal scrolls into view', async ({ page }) => {
  await page.setViewportSize({ width: 853, height: 400 });
  const person = await addPerson();
  await openUsers(page);
  await page.route(`**/api/v1/admin/users/${person.id}`, (route) => route.abort());
  await manage(page, person.username);
  await page.getByRole('textbox').fill(person.username);
  await page.getByRole('button', { name: 'Delete user' }).click();
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
});

test('a user whom another admin deleted makes way for a message', async ({ page }) => {
  const person = await addPerson();
  await openUsers(page);
  await manage(page, person.username);
  await withDatabase((database) => database.users.delete(person.id));
  await page.getByRole('button', { name: 'Disable' }).click();
  await expect(page.getByRole('alert')).toContainText('This user no longer exists');
  await expect(dialogOf(page)).toHaveCount(0);
  await expect(rowOf(page, person.username)).toHaveCount(0);
});

test('admins can’t delete themselves, and are warned before they lose access', async ({ page }) => {
  const admin = await openUsers(page);
  await manage(page, admin.username);
  await expect(dialogOf(page)).toContainText('You can’t delete your own account');
  await expect(page.getByRole('button', { name: 'Delete user' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reset password' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Disable' }).click();
  await expect(dialogOf(page)).toContainText('signed out straight away');
  await page.getByRole('button', { name: 'Cancel' }).click();

  await dialogOf(page).getByText('User', { exact: true }).click();
  await page.getByRole('button', { name: 'Stop being an admin' }).click();
  await expect(titleOf(page)).toHaveText('Page not found');
  await expect(page.getByRole('link', { name: 'Admin' })).toHaveCount(0);
});

test('the list can be asked for again after a failure', async ({ page }) => {
  const admin = await addPerson({ role: 'admin' });
  await page.goto('/');
  await signIn(page, admin.username, admin.password);
  await expect(titleOf(page)).toHaveText('My library');
  await page.route('**/api/v1/admin/users?*', (route) => route.abort());
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('alert')).toContainText('The users couldn’t be loaded');
  await page.unrouteAll();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(rowOf(page, admin.username)).toBeVisible();
});

type Act = (page: Page, person: { username: string }) => Promise<void>;

const resetPassword: Act = async (page) => {
  await page.getByRole('button', { name: 'Reset password' }).click();
  await page.getByRole('textbox', { name: 'Temporary password' }).fill(newPassword());
};

/** What to do before the session ends, and what sends the request. */
const actions: {
  name: string;
  status?: 'pending' | 'disabled';
  prepare?: Act;
  send: Act;
}[] = [
  {
    name: 'adding',
    prepare: async (page) => {
      await page.getByRole('button', { name: 'Add user' }).click();
      await page.getByRole('textbox', { name: 'Username' }).fill(`new-${randomUUID().slice(0, 8)}`);
      await page.getByRole('textbox', { name: 'Temporary password' }).fill(newPassword());
    },
    send: (page) => dialogOf(page).getByRole('button', { name: 'Add user' }).click(),
  },
  {
    name: 'approving',
    status: 'pending',
    send: (page, { username }) => page.getByRole('button', { name: `Approve ${username}` }).click(),
  },
  {
    name: 'declining',
    status: 'pending',
    prepare: (page, { username }) =>
      page.getByRole('button', { name: `Decline ${username}` }).click(),
    send: (page) => dialogOf(page).getByRole('button', { name: 'Decline' }).click(),
  },
  {
    name: 'changing the role',
    prepare: (page, { username }) => manage(page, username),
    send: (page) => dialogOf(page).getByText('Admin', { exact: true }).click(),
  },
  {
    name: 'resetting a password',
    prepare: async (page, person) => {
      await manage(page, person.username);
      await resetPassword(page, person);
    },
    send: (page) => dialogOf(page).getByRole('button', { name: 'Reset password' }).click(),
  },
  {
    name: 'disabling',
    prepare: (page, { username }) => manage(page, username),
    send: (page) => page.getByRole('button', { name: 'Disable' }).click(),
  },
  {
    name: 'enabling',
    status: 'disabled',
    prepare: (page, { username }) => manage(page, username),
    send: (page) => page.getByRole('button', { name: 'Enable' }).click(),
  },
  {
    name: 'deleting',
    prepare: async (page, { username }) => {
      await manage(page, username);
      await page.getByRole('textbox').fill(username);
    },
    send: (page) => page.getByRole('button', { name: 'Delete user' }).click(),
  },
];

for (const { name, status = 'active', prepare, send } of actions) {
  test(`after the session has ended, ${name} leads to sign-in`, async ({ page }) => {
    const person = await addPerson({ status });
    const admin = await openUsers(page);
    await prepare?.(page, person);
    await withDatabase((database) => database.sessions.deleteForUser(admin.id));
    await send(page, person);
    await expect(titleOf(page)).toHaveText('Sign in');
    await expect(page.getByRole('status')).toContainText('You have been signed out');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(dialogOf(page)).toHaveCount(0);
  });
}

test('after the session has ended, loading the list leads to sign-in', async ({ page }) => {
  const admin = await addPerson({ role: 'admin' });
  await page.goto('/');
  await signIn(page, admin.username, admin.password);
  await expect(titleOf(page)).toHaveText('My library');
  await page.route('**/api/v1/admin/users?*', async (route) => {
    await withDatabase((database) => database.sessions.deleteForUser(admin.id));
    await route.continue();
  });
  await page.getByRole('link', { name: 'Admin' }).click();
  await expect(titleOf(page)).toHaveText('Sign in');
  await expect(page.getByRole('alert')).toHaveCount(0);
});
