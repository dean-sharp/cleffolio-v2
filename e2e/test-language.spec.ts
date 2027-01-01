import { type Page, expect, test } from '@playwright/test';
import { capture, layouts, overflowOf } from './support/layouts.ts';

// On the development server, because the built app doesn't have the test language.
test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 10_000 });
test.describe.configure({ mode: 'parallel' });

/** What people typed has no plain letters here, so any that are found are wording of the app. */
const someone = {
  id: '00000000-0000-4000-8000-000000000001',
  username: '用户',
  displayName: 'Дарья',
  email: '用户@例子.公司',
  role: 'user',
  status: 'active',
  signInMethods: ['password'],
  theme: 'device',
  mustChangePassword: false,
  passwordChangedAt: null,
};
const pending = { ...someone, status: 'pending' };
const temporary = { ...someone, mustChangePassword: true };
const admin = { ...someone, id: '00000000-0000-4000-8000-000000000002', role: 'admin' };
const signInOptions = { needsSetup: false, requiresHttps: true, provider: { name: '我们家' } };
const setUpOptions = { ...signInOptions, needsSetup: true };
const password = 'aB3 aB3 aB3 ';

const error = (code: string) => ({ code, message: 'Not for the screen' });

/** Answers in place of the server. Without an answer, the request fails. */
async function answer(page: Page, path: string, status?: number, json?: object): Promise<void> {
  await page.unroute(`**/api/v1/${path}`);
  await page.route(`**/api/v1/${path}`, (route) =>
    status === undefined ? route.abort() : route.fulfill({ status, json: json ?? {} }),
  );
}

/** Leaves a request without an answer, for what shows in the meantime. */
const hold = (page: Page, path: string) => page.route(`**/api/v1/${path}`, () => undefined);

const button = (page: Page) => page.locator('button.button-primary');
const inputs = (page: Page, type: string) => page.locator(`input[type=${type}]:visible`);
const username = (page: Page) => page.locator('input[autocomplete=username]:visible');

async function fillPasswords(page: Page, ...texts: string[]): Promise<void> {
  for (const [index, text] of texts.entries()) await inputs(page, 'password').nth(index).fill(text);
}

async function trySignIn(page: Page): Promise<void> {
  await username(page).fill('anna');
  await fillPasswords(page, password);
  await button(page).click();
}

interface Screen {
  name: string;
  path?: string;
  /** Who is signed in. Nobody, unless given. */
  me?: object;
  options?: object;
  before?: (page: Page) => Promise<unknown>;
  /** What to do to get from the page to the screen. */
  then?: (page: Page) => Promise<unknown>;
  /** Something that only this screen has. */
  shows: string;
}

const pages: Screen[] = [
  ...['/', '/household', '/practice', '/books', '/no-such-page'].map((path) => ({
    name: path,
    path,
    me: someone,
    shows: '.state h2',
  })),
  { name: '/more', path: '/more', me: someone, shows: '.page-section' },
  { name: '/more for an admin', path: '/more', me: admin, shows: 'a[href="/admin"]:visible' },
  { name: '/admin for anyone else', path: '/admin', me: someone, shows: '.state h2' },
  {
    name: 'a page that breaks',
    path: '/more',
    me: someone,
    before: (page) =>
      page.route('**/src/pages/MorePage.tsx*', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: 'export function MorePage() { throw new Error("Broken on purpose"); }',
        }),
      ),
    shows: '.state-error',
  },
  {
    name: 'a failed sign-out',
    path: '/settings',
    me: someone,
    then: async (page) => {
      await answer(page, 'auth/sign-out');
      await page.locator('.page-action button').click();
    },
    shows: '[role=alert]',
  },
  {
    name: 'a failed sign-out from More',
    path: '/more',
    me: someone,
    then: async (page) => {
      await answer(page, 'auth/sign-out');
      await page.locator('.more-end button').click();
    },
    shows: '.more-end [role=alert]',
  },
];

const providerProblems = [
  'provider_cancelled',
  'provider_unreachable',
  'provider_failed',
  'provider_expired',
  'email_in_use',
  'account_disabled',
];

const notices: Screen[] = providerProblems.flatMap((problem) => {
  const path = `/?signInProblem=${problem}`;
  return [
    { name: `${problem}, signed out`, path, shows: '[role=alert]' },
    { name: `${problem}, signed in`, path, me: someone, shows: '.refused-sign-in' },
  ];
});

const signIn: Screen[] = [
  { name: 'sign-in', shows: '.entry-help' },
  {
    name: 'loading',
    before: (page) => hold(page, 'me'),
    shows: '.spinner',
  },
  { name: 'no server', before: (page) => answer(page, 'me'), shows: '.entry-heading' },
  {
    name: 'no secure connection',
    before: (page) =>
      page.addInitScript(() => {
        Object.defineProperty(window, 'isSecureContext', { value: false });
      }),
    shows: '[role=alert]',
  },
  { name: 'no username', then: (page) => button(page).click(), shows: '.field-error' },
  {
    name: 'no password',
    then: async (page) => {
      await username(page).fill('anna');
      await button(page).click();
    },
    shows: '.field-error',
  },
  {
    name: 'signing in',
    then: async (page) => {
      await hold(page, 'auth/sign-in');
      await trySignIn(page);
    },
    shows: '.entry-help',
  },
  ...[
    { code: 'wrong_credentials', status: 401 },
    { code: 'temporary_password_expired', status: 401 },
    { code: 'too_many_attempts', status: 429 },
    { code: 'internal_error', status: 500 },
  ].map(({ code, status }) => ({
    name: code,
    then: async (page: Page) => {
      await answer(page, 'auth/sign-in', status, error(code));
      await trySignIn(page);
    },
    shows: '[role=alert]',
  })),
  {
    name: 'a refused cookie',
    then: async (page) => {
      await answer(page, 'auth/sign-in', 200, someone);
      await trySignIn(page);
    },
    shows: '[role=alert]',
  },
  {
    name: 'a session that ended',
    me: someone,
    then: async (page) => {
      await answer(page, 'me', 401, error('unauthenticated'));
      await page.locator('a[href="/household"]:visible').click();
    },
    shows: '[role=status]',
  },
];

const others: Screen[] = [
  { name: 'setup', options: setUpOptions, shows: '.requirements' },
  {
    name: 'setup with mistakes',
    options: setUpOptions,
    then: async (page) => {
      await fillPasswords(page, password, password);
      await username(page).fill('a!');
      await inputs(page, 'email').fill('anna');
      await button(page).click();
    },
    shows: '.field-error',
  },
  {
    name: 'setup with a long password, typed differently',
    options: setUpOptions,
    then: async (page) => {
      await fillPasswords(page, 'x'.repeat(129), 'y');
      await inputs(page, 'password').last().blur();
    },
    shows: '.field-error',
  },
  {
    name: 'setting up',
    options: setUpOptions,
    then: async (page) => {
      await hold(page, 'auth/setup');
      await fillPasswords(page, password, password);
      await username(page).fill('anna');
      await button(page).click();
    },
    shows: '.requirements',
  },
  {
    name: 'already set up',
    options: setUpOptions,
    then: async (page) => {
      await page.route('**/api/v1/auth/setup', async (route) => {
        // Not before, or the setup screen could already be gone.
        await answer(page, 'auth/options', 200, signInOptions);
        await route.fulfill({ status: 409, json: error('already_set_up') });
      });
      await fillPasswords(page, password, password);
      await username(page).fill('anna');
      await button(page).click();
    },
    shows: '[role=status]',
  },
  { name: 'waiting', me: pending, shows: '.entry-heading' },
  { name: 'still waiting', me: pending, then: (page) => button(page).click(), shows: '.notice' },
  {
    name: 'checking',
    me: pending,
    then: async (page) => {
      await hold(page, 'me');
      await button(page).click();
    },
    shows: '.entry-heading',
  },
  { name: 'a temporary password', me: temporary, shows: '.requirements' },
  {
    name: 'no temporary password',
    me: temporary,
    then: async (page) => {
      await fillPasswords(page, '', password, password);
      await button(page).click();
    },
    shows: '.field-error',
  },
  ...['wrong_password', 'password_unchanged', undefined].map((code) => ({
    name: code ?? 'changing the password',
    me: temporary,
    then: async (page: Page) => {
      if (code) await answer(page, 'me/password', 409, error(code));
      else await hold(page, 'me/password');
      await fillPasswords(page, password, password, password);
      await button(page).click();
    },
    shows: code ? '.field-error' : '.requirements',
  })),
];

const withProvider = { ...someone, signInMethods: ['provider'] };
const withBoth = { ...someone, signInMethods: ['password', 'provider'] };
const withoutEmail = { ...someone, email: null };
const changedAt = '2026-12-29T12:00:00.000Z';

const rowButton = (page: Page, row: number) =>
  page.locator('.settings .list-row').nth(row).locator('button');
const dialogButton = (page: Page) => page.locator('dialog .dialog-actions button').last();
const fieldsOf = (page: Page) => page.locator('dialog .field-control');

/** The dialogs by what they change, with what fills them in and where it is sent. */
const changes = {
  name: { row: 0, path: 'me', texts: ['ж'] },
  email: { row: 1, path: 'me/email', texts: ['ж@例子.公司', password] },
  password: { row: 2, path: 'me/password', texts: [password, password, password] },
  link: { row: 3, path: 'me/provider/link', texts: [password] },
  unlink: { row: 3, path: 'me/provider/unlink', texts: [password] },
};
type Change = keyof typeof changes;

async function openChange(page: Page, change: Change): Promise<void> {
  await rowButton(page, changes[change].row).click();
  await expect(page.locator('dialog')).toBeVisible();
}

async function sendChange(page: Page, change: Change): Promise<void> {
  await openChange(page, change);
  for (const [index, text] of changes[change].texts.entries()) {
    await fieldsOf(page).nth(index).fill(text);
  }
  await dialogButton(page).click();
}

const personFor = (change: Change) => (change === 'unlink' ? withBoth : someone);

const settingsScreens: Screen[] = [
  { name: 'settings', shows: '.list-row' },
  {
    name: 'settings with a date',
    me: { ...withBoth, passwordChangedAt: changedAt },
    shows: '.list',
  },
  { name: 'settings without a password', me: withProvider, shows: '.list-row:nth-child(4)' },
  { name: 'settings without an email', me: withoutEmail, shows: '.list-row' },
  {
    name: 'settings without the provider',
    before: (page) => answer(page, 'auth/options'),
    shows: '.list-row:nth-child(4) button',
  },
  {
    name: 'a theme that wasn’t saved',
    then: async (page) => {
      await page.route('**/api/v1/me', (route) => route.abort());
      await page.locator('.segment').last().click();
    },
    shows: '.settings-display [role=alert]',
  },
  ...(Object.keys(changes) as Change[]).flatMap((change): Screen[] => [
    {
      name: `change: ${change}`,
      me: personFor(change),
      then: (page) => openChange(page, change),
      shows: 'dialog',
    },
    {
      name: `change under way: ${change}`,
      me: personFor(change),
      then: async (page) => {
        await hold(page, changes[change].path);
        await sendChange(page, change);
        await expect(page.locator('dialog .dialog-actions button').first()).toBeDisabled();
      },
      shows: 'dialog',
    },
  ]),
  {
    name: 'add an email',
    me: withoutEmail,
    then: (page) => openChange(page, 'email'),
    shows: 'dialog',
  },
  ...['', 'x'.repeat(51)].map((text) => ({
    name: text ? 'a name that is too long' : 'an empty name',
    then: async (page: Page) => {
      await openChange(page, 'name');
      await fieldsOf(page).fill(text);
      await dialogButton(page).click();
      // What was typed has to stay, but isn't wording of the app.
      await fieldsOf(page).fill('ж');
    },
    shows: 'dialog .field-error',
  })),
  {
    name: 'an email that isn’t one',
    then: async (page) => {
      await openChange(page, 'email');
      await fieldsOf(page).first().fill('ж');
      await fieldsOf(page).last().fill(password);
      await dialogButton(page).click();
    },
    shows: 'dialog .field-error',
  },
  ...(
    [
      ['name', 'internal_error'],
      ['email', 'wrong_password'],
      ['email', 'email_taken'],
      ['email', 'too_many_attempts'],
      ['password', 'wrong_password'],
      ['password', 'password_unchanged'],
      ['link', 'wrong_password'],
      ['link', 'provider_already_linked'],
      ['link', 'provider_unreachable'],
      ['unlink', 'wrong_password'],
      ['unlink', 'provider_not_linked'],
      ['unlink', 'last_sign_in_method'],
    ] as const
  ).map(([change, code]) => {
    const isAtField = ['wrong_password', 'email_taken', 'password_unchanged'].includes(code);
    const statuses: Partial<Record<string, number>> = {
      internal_error: 500,
      too_many_attempts: 429,
    };
    return {
      name: `${change}: ${code}`,
      me: personFor(change),
      then: async (page: Page) => {
        await answer(page, changes[change].path, statuses[code] ?? 409, error(code));
        if (change === 'name') {
          // The same address as asking who is signed in.
          await page.route('**/api/v1/me', (route) =>
            route.fulfill({ status: 500, json: error(code) }),
          );
        }
        await sendChange(page, change);
      },
      shows: isAtField ? 'dialog .field-error' : 'dialog [role=alert]',
    };
  }),
  ...(['email', 'password'] as const).flatMap((change): Screen[] => {
    const purpose = change === 'email' ? 'change_email' : 'set_password';
    const path = `/settings?providerReturn=confirmed_${purpose}`;
    const fill = async (page: Page) => {
      for (const [index, text] of changes[change].texts.slice(0, -1).entries()) {
        await fieldsOf(page).nth(index).fill(text);
      }
      await dialogButton(page).click();
    };
    return [
      {
        name: `sign in again: ${change}`,
        me: withProvider,
        then: (page) => openChange(page, change),
        shows: 'dialog',
      },
      { name: `signed in again: ${change}`, path, me: withProvider, shows: 'dialog .field' },
      {
        name: `under way without a password: ${change}`,
        path,
        me: withProvider,
        then: async (page) => {
          await hold(page, changes[change].path);
          await fill(page);
        },
        shows: 'dialog .dialog-actions :disabled',
      },
      {
        name: `${change}: sign_in_again`,
        path,
        me: withProvider,
        then: async (page) => {
          await answer(page, changes[change].path, 409, error('sign_in_again'));
          await fill(page);
        },
        shows: 'dialog [role=alert]',
      },
    ];
  }),
  ...[409, undefined].map((status) => ({
    name: status ? 'sign in again: provider_not_linked' : 'going to sign in again',
    me: withProvider,
    then: async (page: Page) => {
      if (status) await answer(page, 'me/provider/confirm', status, error('provider_not_linked'));
      else await hold(page, 'me/provider/confirm');
      await openChange(page, 'email');
      await dialogButton(page).click();
    },
    shows: status ? 'dialog [role=alert]' : 'dialog .dialog-actions :disabled',
  })),
  ...(['name', 'email', 'password', 'unlink'] as const).map((change) => ({
    name: `done: ${change}`,
    me: personFor(change),
    then: async (page: Page) => {
      await answer(page, changes[change].path, 200, someone);
      await sendChange(page, change);
    },
    shows: '.settings-notice [role=status]',
  })),
  {
    name: 'done: removing an email',
    then: async (page) => {
      await answer(page, 'me/email', 200, withoutEmail);
      await openChange(page, 'email');
      await fieldsOf(page).first().fill('');
      await fieldsOf(page).last().fill(password);
      await dialogButton(page).click();
    },
    shows: '.settings-notice [role=status]',
  },
  {
    name: 'done: a first password',
    path: '/settings?providerReturn=confirmed_set_password',
    me: withProvider,
    then: async (page) => {
      await answer(page, 'me/password', 200, withBoth);
      for (const field of [0, 1]) await fieldsOf(page).nth(field).fill(password);
      await dialogButton(page).click();
    },
    shows: '.settings-notice [role=status]',
  },
  {
    name: 'done: linking',
    path: '/settings?providerReturn=linked',
    me: withBoth,
    shows: '.settings-notice [role=status]',
  },
  ...[
    'provider_cancelled',
    'provider_failed',
    'provider_expired',
    'provider_taken',
    'provider_already_linked',
    'provider_other_account',
    'provider_not_recent',
    'provider_time_missing',
  ].map((result) => ({
    name: `back with ${result}`,
    path: `/settings?providerReturn=${result}`,
    shows: '.settings-notice [role=alert]',
  })),
];
const settings = settingsScreens.map((screen) => ({ path: '/settings', me: someone, ...screen }));

const other = (number: number, values: object) => ({
  ...someone,
  id: `00000000-0000-4000-8000-00000000001${String(number)}`,
  createdAt: '2026-12-29T12:00:00.000Z',
  ...values,
});
const [byPassword, byProvider, disabled, waiting, waitingWithoutEmail] = [
  other(0, {}),
  other(1, { signInMethods: ['provider'], role: 'admin' }),
  other(2, { signInMethods: ['password', 'provider'], status: 'disabled' }),
  other(3, { signInMethods: ['provider'], status: 'pending' }),
  other(4, { signInMethods: ['provider'], status: 'pending', role: 'admin', email: null }),
];
const everyone = [
  { ...admin, createdAt: '2026-12-29T12:00:00.000Z' },
  byPassword,
  byProvider,
  disabled,
  waiting,
  waitingWithoutEmail,
];

const answerUsers = (page: Page, items: object[] = everyone) =>
  answer(page, 'admin/users?*', 200, { items, total: items.length });

/** Opens "Manage" for a user, by their place in the table. */
async function manage(page: Page, user: { id: string }): Promise<void> {
  const shown = everyone.filter((one) => !('status' in one) || one.status !== 'pending');
  await page
    .locator('.user-manage button')
    .nth(shown.findIndex(({ id }) => id === user.id))
    .click();
  await expect(page.locator('dialog .list')).toBeVisible();
}

const accessButton = (page: Page) => page.locator('dialog .list-row').nth(2).locator('button');
const resetButton = (page: Page) => page.locator('dialog .list-row').nth(1).locator('button');
const submitButton = (page: Page) => page.locator('dialog .dialog-actions button').last();

async function openAdding(page: Page): Promise<void> {
  await page.locator('.page-action button').click();
  await expect(page.locator('dialog')).toBeVisible();
}

async function fillNewUser(page: Page, name: string, email: string, text = password) {
  const fields = page.locator('dialog .field-control');
  await fields.nth(0).fill(name);
  await fields.nth(1).fill(email);
  await fields.nth(2).fill(text);
}

async function add(page: Page): Promise<void> {
  await openAdding(page);
  await fillNewUser(page, 'anna', '');
  await submitButton(page).click();
}

async function reset(page: Page, user = byPassword): Promise<void> {
  await manage(page, user);
  await resetButton(page).click();
  await page.locator('dialog .field-control').fill(password);
}

async function confirmDeletion(page: Page): Promise<void> {
  await manage(page, byPassword);
  await page.locator('dialog .field-control').fill(byPassword.username);
  await submitButton(page).click();
}

const actionOn = (user: { id: string }, action = '') => `admin/users/${user.id}${action}`;

const userScreens: Screen[] = [
  { name: 'users', shows: '.pending-user' },
  {
    name: 'users without a provider',
    options: { ...signInOptions, provider: null },
    shows: '.pending-user',
  },
  { name: 'loading the users', before: (page) => hold(page, 'admin/users?*'), shows: '.spinner' },
  {
    name: 'no users without a server',
    before: (page) => answer(page, 'admin/users?*'),
    shows: '.state-error',
  },
  { name: 'add a user', then: openAdding, shows: 'dialog .requirements' },
  {
    name: 'add a user with mistakes',
    then: async (page) => {
      await openAdding(page);
      await fillNewUser(page, 'a!', 'anna');
      await submitButton(page).click();
    },
    shows: 'dialog .field-error',
  },
  {
    name: 'add a user with a long password',
    then: async (page) => {
      await openAdding(page);
      await fillNewUser(page, 'anna', '', 'x'.repeat(129));
    },
    shows: 'dialog .requirements',
  },
  ...['username_taken', 'email_taken', 'internal_error'].map((code) => ({
    name: `add a user: ${code}`,
    then: async (page: Page) => {
      await answer(page, 'admin/users', code === 'internal_error' ? 500 : 409, error(code));
      await add(page);
    },
    shows: code === 'internal_error' ? 'dialog [role=alert]' : 'dialog .field-error',
  })),
  {
    name: 'adding a user',
    then: async (page) => {
      await hold(page, 'admin/users');
      await add(page);
    },
    shows: 'dialog',
  },
  {
    name: 'a user was added',
    then: async (page) => {
      await answer(page, 'admin/users', 201, byPassword);
      await add(page);
    },
    shows: '.users [role=status]',
  },
  { name: 'manage a user', then: (page) => manage(page, byPassword), shows: 'dialog' },
  { name: 'manage a disabled user', then: (page) => manage(page, disabled), shows: 'dialog' },
  { name: 'manage yourself', then: (page) => manage(page, admin), shows: 'dialog' },
  ...['last_admin', 'own_account', 'not_active', 'internal_error'].map((code) => ({
    name: `disable a user: ${code}`,
    then: async (page: Page) => {
      const status = code === 'internal_error' ? 500 : 409;
      await answer(page, actionOn(byPassword, '/disable'), status, error(code));
      await manage(page, byPassword);
      await accessButton(page).click();
    },
    shows: 'dialog [role=alert]',
  })),
  ...[byPassword, disabled].map((user) => ({
    name: user === disabled ? 'enabling a user' : 'disabling a user',
    then: async (page: Page) => {
      await hold(page, actionOn(user, user === disabled ? '/enable' : '/disable'));
      await manage(page, user);
      await accessButton(page).click();
    },
    shows: 'dialog',
  })),
  {
    name: 'changing a role',
    then: async (page) => {
      await hold(page, actionOn(byPassword));
      await manage(page, byPassword);
      await page.locator('dialog .segment').last().click();
    },
    shows: 'dialog :disabled',
  },
  {
    name: 'a user who was gone before a reset',
    then: async (page) => {
      await answer(page, actionOn(byPassword, '/reset-password'), 404, error('not_found'));
      await reset(page);
      await answerUsers(page, [...everyone.filter((user) => user !== byPassword)]);
      await submitButton(page).click();
    },
    shows: '.users [role=alert]',
  },
  {
    name: 'a user who is gone',
    then: async (page) => {
      await answer(page, actionOn(byPassword, '/disable'), 404, error('not_found'));
      await manage(page, byPassword);
      await answerUsers(page, [...everyone.filter((user) => user !== byPassword)]);
      await accessButton(page).click();
    },
    shows: '.users [role=alert]',
  },
  ...['leave the role', 'disable yourself'].flatMap((name, index) =>
    [false, true].map((isBusy) => ({
      name: isBusy ? `${name}, under way` : name,
      then: async (page: Page) => {
        await hold(page, actionOn(admin, index === 0 ? '' : '/disable'));
        await manage(page, admin);
        if (index === 0) await page.locator('dialog .segment').first().click();
        else await accessButton(page).click();
        await expect(page.locator('dialog .list')).toHaveCount(0);
        if (isBusy) await submitButton(page).click();
      },
      shows: 'dialog',
    })),
  ),
  ...['leave the role', 'disable yourself'].map((name, index) => ({
    name: `${name}: last_admin`,
    then: async (page: Page) => {
      await answer(page, actionOn(admin, index === 0 ? '' : '/disable'), 409, error('last_admin'));
      await manage(page, admin);
      if (index === 0) await page.locator('dialog .segment').first().click();
      else await accessButton(page).click();
      await expect(page.locator('dialog .list')).toHaveCount(0);
      await submitButton(page).click();
    },
    shows: 'dialog [role=alert]',
  })),
  ...['not_pending', 'internal_error'].map((code) => ({
    name: `decline a user: ${code}`,
    then: async (page: Page) => {
      const status = code === 'internal_error' ? 500 : 409;
      await answer(page, actionOn(waiting, '/decline'), status, error(code));
      await page.locator('.pending-user button').first().click();
      await submitButton(page).click();
    },
    shows: 'dialog [role=alert]',
  })),
  {
    name: 'approve a user: internal_error',
    then: async (page) => {
      await answer(page, actionOn(waiting, '/approve'), 500, error('internal_error'));
      await page.locator('.pending-user button').nth(1).click();
    },
    shows: '.users [role=alert]',
  },
  ...[byPassword, byProvider].map((user) => ({
    name: user === byProvider ? 'reset for a provider-only user' : 'reset a password',
    then: (page: Page) => reset(page, user),
    shows: 'dialog .requirements',
  })),
  {
    name: 'a reset that failed',
    then: async (page) => {
      await answer(page, actionOn(byPassword, '/reset-password'));
      await reset(page);
      await submitButton(page).click();
    },
    shows: 'dialog [role=alert]',
  },
  {
    name: 'resetting a password',
    then: async (page) => {
      await hold(page, actionOn(byPassword, '/reset-password'));
      await reset(page);
      await submitButton(page).click();
    },
    shows: 'dialog .requirements',
  },
  {
    name: 'a password was reset',
    then: async (page) => {
      await answer(page, actionOn(byPassword, '/reset-password'), 200, byPassword);
      await reset(page);
      await submitButton(page).click();
    },
    shows: '.users [role=status]',
  },
  {
    name: 'deleting a user',
    then: async (page) => {
      await hold(page, actionOn(byPassword));
      await confirmDeletion(page);
    },
    shows: 'dialog',
  },
  {
    name: 'a user was deleted',
    then: async (page) => {
      await answer(page, actionOn(byPassword), 204);
      await confirmDeletion(page);
    },
    shows: '.users [role=status]',
  },
  ...[false, true].map((isBusy) => ({
    name: isBusy ? 'declining a user' : 'decline a user',
    then: async (page: Page) => {
      await hold(page, actionOn(waiting, '/decline'));
      await page.locator('.pending-user button').first().click();
      if (isBusy) await submitButton(page).click();
    },
    shows: 'dialog',
  })),
  {
    name: 'a user was declined',
    then: async (page) => {
      await answer(page, actionOn(waiting, '/decline'), 204);
      await page.locator('.pending-user button').first().click();
      await submitButton(page).click();
    },
    shows: '.users [role=status]',
  },
  ...['approving a user', 'a user was approved'].map((name, index) => ({
    name,
    then: async (page: Page) => {
      if (index === 0) await hold(page, actionOn(waiting, '/approve'));
      else await answer(page, actionOn(waiting, '/approve'), 200, waiting);
      await page.locator('.pending-user button').nth(1).click();
    },
    shows: index === 0 ? '.pending-user' : '.users [role=status]',
  })),
];
const users = userScreens.map((screen) => ({
  path: '/admin',
  me: admin,
  ...screen,
  before: async (page: Page) => {
    await answerUsers(page);
    await screen.before?.(page);
  },
}));
/** In parts, because several tests run side by side, and these are too many for one. */
function inParts(name: string, screens: Screen[], size = 11): Record<string, Screen[]> {
  return Object.fromEntries(
    Array.from({ length: Math.ceil(screens.length / size) }, (_, part) => [
      `${name}, part ${String(part + 1)}`,
      screens.slice(part * size, (part + 1) * size),
    ]),
  );
}

async function open(page: Page, screen: Screen): Promise<void> {
  const { path = '/', me, options = signInOptions } = screen;
  await answer(page, 'me', me ? 200 : 401, me ?? error('unauthenticated'));
  await answer(page, 'auth/options', 200, options);
  await screen.before?.(page);
  await page.goto(`${path}${path.includes('?') ? '&' : '?'}testLanguage=on`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  if (screen.then) {
    // Not the heading for screen readers, which is there while the page is loading.
    await expect(page.locator('main h1:not(.visually-hidden)')).toBeVisible();
    await screen.then(page);
  }
  await expect(page.locator(screen.shows).first()).toBeVisible();
}

/** Everything that is shown or read out, if it has a plain letter in it. */
async function findEnglish(page: Page): Promise<string[]> {
  const texts = await page.evaluate(() => {
    const found = [document.title];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      if (!walker.currentNode.parentElement?.closest('script, style')) {
        found.push(walker.currentNode.textContent ?? '');
      }
    }
    for (const element of document.body.querySelectorAll('*')) {
      for (const { name, value } of element.attributes) {
        if (
          /^(alt|title|placeholder|aria-(label|description|roledescription|valuetext))$/.test(name)
        )
          found.push(value);
      }
    }
    return found;
  });
  expect(texts.length).toBeGreaterThan(2);
  return texts.filter((text) => /[a-z]/i.test(text.replaceAll('Cleffolio', '')));
}

/** Text that sticks out of what it is in, or that is on top of something else. */
const findMisplaced = (page: Page) =>
  page.evaluate(() => {
    const problems: string[] = [];
    const items: { name: string; element: Element; boxes: DOMRect[] }[] = [];
    /** What is only for screen readers is clipped away, as `.visually-hidden` does. */
    const isClipped = (element: Element | null): boolean =>
      element !== null &&
      (getComputedStyle(element).clipPath === 'inset(50%)' || isClipped(element.parentElement));
    const isShown = (element: Element) =>
      element.checkVisibility() && !element.closest('.skip-link') && !isClipped(element);

    // An open dialog is meant to cover the page, which has a screen of its own in this test.
    const shown = document.querySelector('dialog:modal') ?? document.body;
    const walker = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { currentNode: node } = walker;
      const element = node.parentElement;
      if (!element || !node.textContent?.trim() || !isShown(element)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      items.push({ name: node.textContent, element, boxes: [...range.getClientRects()] });
    }
    for (const { name, element, boxes } of items) {
      for (const box of boxes) {
        for (let around: Element | null = element; around; around = around.parentElement) {
          if (getComputedStyle(around).display === 'inline') continue;
          const { left, right, top, bottom } = around.getBoundingClientRect();
          const sideways = Math.max(left - box.left, box.right - right);
          // The box of a letter is a little higher than its line.
          const upright = Math.max(top - box.top, box.bottom - bottom) - 5;
          if (Math.max(sideways, upright) > 1) problems.push(`“${name}” leaves ${around.tagName}`);
          // What is further down in something that scrolls can still be reached.
          if (/auto|scroll/.test(getComputedStyle(around).overflowY)) break;
        }
      }
    }

    for (const element of shown.querySelectorAll('svg, input')) {
      // Not a radio button that covers its label unseen, as in SegmentedControl.
      if (isShown(element) && getComputedStyle(element).opacity !== '0') {
        items.push({ name: element.tagName, element, boxes: [element.getBoundingClientRect()] });
      }
    }
    // The page scrolls behind the bottom menu.
    const isInMenu = (element: Element) => element.closest('.bottom-menu') !== null;
    for (const [index, one] of items.entries()) {
      for (const other of items.slice(index + 1)) {
        if (isInMenu(one.element) !== isInMenu(other.element)) continue;
        const overlap = one.boxes.some((a) =>
          other.boxes.some(
            (b) =>
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 5,
          ),
        );
        if (overlap) problems.push(`“${one.name}” is on top of “${other.name}”`);
      }
    }

    for (const input of shown.querySelectorAll<HTMLInputElement>('input[placeholder]')) {
      const style = getComputedStyle(input);
      const pen = document.createElement('canvas').getContext('2d');
      if (!pen) throw new Error('Text can’t be measured');
      pen.font = style.font;
      const room = input.clientWidth - Number.parseFloat(style.paddingLeft) * 2;
      if (pen.measureText(input.placeholder).width > room) {
        problems.push(`“${input.placeholder}” is cut off`);
      }
    }
    return problems;
  });

for (const { name: layout, use } of layouts) {
  test.describe(layout, () => {
    test.use(use);

    for (const [group, screens] of Object.entries({
      pages,
      notices,
      signIn,
      others,
      ...inParts('settings', settings),
      ...inParts('users', users),
    })) {
      test(`no English is left, and longer words fit: ${group}`, async ({ page }, testInfo) => {
        test.setTimeout(90_000);
        for (const screen of screens) {
          await test.step(screen.name, async () => {
            // A page of its own, so that nothing is left of the last screen.
            const fresh = await page.context().newPage();
            await open(fresh, screen);
            await fresh.evaluate(() => document.fonts.ready);
            await capture(fresh, testInfo, `${screen.name}-${layout}`, { fullPage: true });
            expect.soft(await findEnglish(fresh), screen.name).toEqual([]);
            expect.soft(await findMisplaced(fresh), screen.name).toEqual([]);
            expect
              .soft(await overflowOf(fresh.locator('html')), screen.name)
              .toBeLessThanOrEqual(0);
            await fresh.close();
          });
        }
      });
    }
  });
}

test('the checks find English, and text that is cut off or covered', async ({ page }) => {
  await open(page, { name: 'sign-in', shows: '.entry-help' });
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      `<p title="Plain"></p>
      <p style="width: 40px; overflow: hidden; white-space: nowrap">ŴŴŴŴŴŴŴŴŴŴ</p>
      <p style="height: 10px">ÉÉÉÉÉ ÉÉÉÉÉ</p>
      <p>ÅÅÅÅÅ</p><p style="margin-top: -1.4em">ÖÖÖÖÖ</p>
      <input placeholder="ÛÛÛÛÛÛÛÛÛÛ" style="width: 40px">`,
    );
  });
  expect(await findEnglish(page)).toEqual(['Plain']);
  const misplaced = (await findMisplaced(page)).join('\n');
  for (const text of [
    '“ŴŴŴŴŴŴŴŴŴŴ” leaves P',
    '“ÉÉÉÉÉ ÉÉÉÉÉ” leaves P',
    '“ÛÛÛÛÛÛÛÛÛÛ” is cut off',
  ]) {
    expect(misplaced).toContain(text);
  }
  expect(misplaced).toContain('“ÅÅÅÅÅ” is on top of “ÖÖÖÖÖ”');
});

test('the test language stays on in its tab until it is turned off', async ({ page }) => {
  await answer(page, 'me', 200, someone);
  const html = page.locator('html');
  await page.goto('/');
  await expect(html).toHaveAttribute('lang', 'en-GB');
  await page.goto('/?testLanguage=on');
  await expect(html).toHaveAttribute('lang', 'en-XA');
  await page.goto('/books');
  await expect(html).toHaveAttribute('lang', 'en-XA');
  await page.goto('/books?testLanguage=off');
  await expect(html).toHaveAttribute('lang', 'en-GB');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Books');
});
