import { expect, test } from 'vitest';
import { packageName } from './index.ts';

test('the placeholder names its package', () => {
  expect(packageName).toBe('@cleffolio/api-client');
});
