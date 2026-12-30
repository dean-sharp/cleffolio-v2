import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, test, vi } from 'vitest';
import { routes } from './routes.tsx';

function show(path: string): string {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return renderToStaticMarkup(<RouterProvider router={router} />);
}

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
  expect(show(path)).toContain(`<h1>${title}</h1>`);
});

test('a page that breaks says so and leaves the menu in place', async () => {
  const [shell] = routes;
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
