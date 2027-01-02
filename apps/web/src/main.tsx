import './no-eval.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router';
import './messages/index.ts';
import { routes } from './routes.tsx';
import './styles/index.css';

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

// Never true in the built app, so the build leaves the test language out.
if (import.meta.env.DEV) {
  const { showTestLanguageIfAsked } = await import('./messages/test-language.ts');
  await showTestLanguageIfAsked();
}

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={createBrowserRouter(routes)} />
  </StrictMode>,
);
