import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { App } from './App.tsx';

test('the app shows its name', () => {
  expect(renderToStaticMarkup(<App />)).toContain('<h1>Cleffolio</h1>');
});
