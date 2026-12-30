import type { RouteObject } from 'react-router';
import { MorePage } from './pages/MorePage.tsx';
import {
  AdminPage,
  BooksPage,
  BrokenPage,
  HouseholdPage,
  LibraryPage,
  NotFoundPage,
  PracticePage,
  SettingsPage,
} from './pages/placeholders.tsx';
import { Shell } from './shell/Shell.tsx';

export const routes: RouteObject[] = [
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
