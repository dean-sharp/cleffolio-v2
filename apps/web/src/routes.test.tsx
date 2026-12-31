import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';
import { SessionContext, type Session } from './account/session.ts';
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
  signOut: () => Promise.resolve(undefined),
};

function show(path: string): string {
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  return renderToStaticMarkup(
    <SessionContext value={session}>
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
  ['/admin', 'Admin'],
  ['/no-such-page', 'Page not found'],
])('%s shows the page called %s', (path, title) => {
  expect(show(path)).toContain(`<h1 id="page-title">${title}</h1>`);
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

  const html = renderToStaticMarkup(<RouterProvider router={router} />);
  expect(html).toContain('This page couldn’t be shown');
  expect(html).toContain('Try again');
  expect(html).toContain('aria-label="Main"');
});

test('a menu item is selected inside its page, but not at an address that only starts the same', () => {
  const practice = /<a aria-current="true"[^>]*href="\/practice"/;
  expect(show('/practice/2026')).toMatch(practice);
  expect(show('/practice-old')).not.toMatch(practice);
});
