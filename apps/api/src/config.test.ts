import path from 'node:path';
import { expect, test } from 'vitest';
import { ConfigError, readConfig } from './config.ts';

test('nothing has to be set, and an empty variable is the same as none', () => {
  const config = readConfig({});

  expect(config).toMatchObject({
    host: '127.0.0.1',
    port: 3000,
    trustedProxies: [],
    allowHttp: false,
    dataFolder: path.join(import.meta.dirname, '../../../data'),
    database: { type: 'sqlite' },
  });
  expect(
    readConfig({
      HOST: '',
      PORT: '',
      DATA_DIR: '',
      DATABASE_URL: '',
      TRUST_PROXY: '',
      ALLOW_HTTP: '',
    }),
  ).toEqual(config);
});

test('every setting is used', () => {
  const connectionString = 'postgres://localhost/cleffolio';
  expect(
    readConfig({
      HOST: '0.0.0.0',
      PORT: '8080',
      DATA_DIR: '/data',
      DATABASE_URL: connectionString,
      ALLOW_HTTP: 'true',
      TRUST_PROXY: '10.0.0.1, 172.18.0.0/16,fd00::/8',
    }),
  ).toEqual({
    host: '0.0.0.0',
    port: 8080,
    allowHttp: true,
    dataFolder: path.resolve('/data'),
    database: { type: 'postgres', connectionString },
    trustedProxies: ['10.0.0.1', '172.18.0.0/16', 'fd00::/8'],
  });
});

test.each([
  ['PORT', 'http'],
  ['PORT', '65536'],
  ['PORT', '-1'],
  ['PORT', '80.5'],
  ['TRUST_PROXY', 'true'],
  ['TRUST_PROXY', '10.0.0.1,'],
  ['TRUST_PROXY', '10.0.0.0/33'],
  ['TRUST_PROXY', '0.0.0.0/0'],
  ['TRUST_PROXY', '10.0.0.0/8/8'],
  ['ALLOW_HTTP', 'yes'],
  ['DATABASE_URL', 'localhost'],
  ['DATABASE_URL', 'mysql://localhost/cleffolio'],
])('%s can’t be "%s", and the message names the setting', (name, value) => {
  const read = () => readConfig({ [name]: value });
  expect(read).toThrow(ConfigError);
  expect(read).toThrow(new RegExp(`^${name} must `));
});

test('a wrong DATABASE_URL is not repeated, because it can hold a password', () => {
  expect(() => readConfig({ DATABASE_URL: 'mysql://user:secret@host/db' })).toThrow(
    expect.objectContaining({ message: expect.not.stringContaining('secret') as string }),
  );
});
