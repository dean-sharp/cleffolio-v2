import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';
import {
  findProviderProblem,
  SessionContext,
  withoutParameter,
  type Session,
} from './account/session.ts';
import './messages/index.ts';
import { appRoutes, routes } from './routes.tsx';

const session: Session = {
  user: {
    id: '00000000-0000-4000-8000-000000000001',
    username: 'anna',
    displayName: 'Anna',
    email: null,
    role: 'user',
    status: 'active',
    signInMethods: ['password'],
    theme: 'device',
    mustChangePassword: false,
    passwordChangedAt: null,
  },
  refresh: () => Promise.resolve({ step: 'loading' }),
  updateUser: () => undefined,
  refusedSignIn: undefined,
  dismissRefusedSignIn: () => undefined,
  signOut: () => Promise.resolve(undefined),
};

const admin: Session = { ...session, user: { ...session.user, role: 'admin' } };

function show(path: string, as = session): string {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  return renderToStaticMarkup(
    <SessionContext value={as}>
      <RouterProvider router={router} />
    </SessionContext>,
  );
}

test('nothing of the app shows before the server has said who is signed in', () => {
  const router = createMemoryRouter(routes, { initialEntries: ['/practice'] });
  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  expect(html).toContain('Loading…');
  expect(html).not.toContain('Practice');
});

test.each([
  ['/', 'My library'],
  ['/household', 'Household library'],
  ['/practice', 'Practice'],
  ['/books', 'Books'],
  ['/more', 'More'],
  ['/settings', 'Settings'],
  ['/admin', 'Page not found'],
  ['/no-such-page', 'Page not found'],
])('%s shows the page called %s', (path, title) => {
  expect(show(path)).toContain(`<h1 id="page-title">${title}</h1>`);
});

test('only an admin gets the Admin page and the links to it', () => {
  expect(show('/admin', admin)).toContain('<h1 id="page-title">Admin</h1>');
  for (const path of ['/', '/more']) {
    expect(show(path, admin)).toContain('href="/admin"');
    expect(show(path)).not.toContain('href="/admin"');
  }
  // Word for word what any other wrong address shows.
  const withoutLinks = (html: string) => html.replaceAll(/<nav.*?<\/nav>/g, '');
  expect(withoutLinks(show('/admin'))).toBe(withoutLinks(show('/no-such-page')));
});

test('a page that breaks says so and leaves the menu in place', async () => {
  const [shell] = appRoutes;
  const [pages] = shell?.children ?? [];
  const breaks = {
    path: '/',
    loader: () => {
      throw new Error('Broken on purpose');
    },
  };
  const router = createMemoryRouter([
    { element: shell?.element, children: [{ ...pages, index: false, children: [breaks] }] },
  ]);
  await vi.waitUntil(() => router.state.initialized);

  const html = renderToStaticMarkup(
    <SessionContext value={session}>
      <RouterProvider router={router} />
    </SessionContext>,
  );
  expect(html).toContain('This page couldn’t be shown');
  expect(html).toContain('Try again');
  expect(html).toContain('aria-label="Main"');
});

test('a menu item is selected inside its page, but not at an address that only starts the same', () => {
  const practice = /<a aria-current="true"[^>]*href="\/practice"/;
  expect(show('/practice/2026')).toMatch(practice);
  expect(show('/practice-old')).not.toMatch(practice);
});

test.each([
  ['?signInProblem=email_in_use', 'email_in_use', ''],
  [
    '?month=2026-12&q=a%20b+c&signInProblem=account_disabled',
    'account_disabled',
    '?month=2026-12&q=a%20b+c',
  ],
  ['?signInProblem=made_up&month=2026-12', undefined, '?month=2026-12'],
  ['?month=2026-12', undefined, '?month=2026-12'],
  ['', undefined, ''],
])('the sign-in problem in “%s” is %s, and the rest is left alone', (search, problem, rest) => {
  expect(findProviderProblem(search)).toBe(problem);
  expect(withoutParameter(search, 'signInProblem')).toBe(rest);
});
