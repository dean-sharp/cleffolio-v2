import type { RouteObject } from 'react-router';
import { AccountGate } from './account/AccountGate.tsx';
import { AdminPage } from './admin/AdminUsersPage.tsx';
import { MorePage } from './pages/MorePage.tsx';
import {
  BooksPage,
  BrokenPage,
  HouseholdPage,
  LibraryPage,
  NotFoundPage,
  PracticePage,
} from './pages/placeholders.tsx';
import { SettingsPage } from './settings/SettingsPage.tsx';
import { Shell } from './shell/Shell.tsx';

/** The app itself, for someone who is signed in. */
export const appRoutes: RouteObject[] = [
  {
    element: <Shell />,
    children: [
      {
        // Inside the shell, so the menu still works when a page breaks.
        errorElement: <BrokenPage />,
        children: [
          { path: '/', element: <LibraryPage /> },
          { path: '/household', element: <HouseholdPage /> },
          { path: '/practice', element: <PracticePage /> },
          { path: '/books', element: <BooksPage /> },
          { path: '/more', element: <MorePage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/admin', element: <AdminPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export const routes: RouteObject[] = [{ element: <AccountGate />, children: appRoutes }];
