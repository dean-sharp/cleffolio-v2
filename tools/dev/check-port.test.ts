import { createServer, type AddressInfo } from 'node:net';
import { expect, test } from 'vitest';
import { portProblem } from './check-port.ts';

test('a port in use is a problem, and a free one is not', async () => {
  const other = createServer();
  await new Promise<void>((resolve) => {
    other.listen(0, '127.0.0.1', resolve);
  });
  const { port } = other.address() as AddressInfo;

  expect(await portProblem('127.0.0.1', port)).toContain(`Port ${String(port)}`);
  expect(await portProblem('127.0.0.1', port)).toContain('already in use');

  await new Promise((resolve) => other.close(resolve));
  expect(await portProblem('127.0.0.1', port)).toBeUndefined();
});
