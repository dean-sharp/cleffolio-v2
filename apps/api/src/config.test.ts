import path from 'node:path';
import { describe, expect, test } from 'vitest';
import { ConfigError, readConfig } from './config.ts';

test('nothing has to be set, and an empty variable is the same as none', () => {
  const config = readConfig({});

  expect(config).toMatchObject({
    host: '127.0.0.1',
    port: 3000,
    trustedProxies: [],
    allowHttp: false,
    provider: null,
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
      OIDC_ISSUER: '',
      OIDC_CLIENT_ID: '',
      OIDC_CLIENT_SECRET: '',
      OIDC_NAME: '',
      OIDC_ALLOWLIST: ' ',
      APP_URL: '',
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
    provider: null,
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

describe('the provider', () => {
  const settings = {
    OIDC_ISSUER: 'https://login.example.com/application/o/cleffolio/',
    OIDC_CLIENT_ID: 'cleffolio',
    OIDC_CLIENT_SECRET: 'a secret',
    OIDC_NAME: 'Our house',
    OIDC_ALLOWLIST: 'Anna@Example.com, example.org',
    APP_URL: 'https://cleffolio.example.com/',
  };

  test('every setting is used', () => {
    expect(readConfig(settings).provider).toEqual({
      issuer: new URL(settings.OIDC_ISSUER),
      clientId: 'cleffolio',
      clientSecret: 'a secret',
      name: 'Our house',
      allowlist: { emails: ['anna@example.com'], domains: ['example.org'] },
      appUrl: 'https://cleffolio.example.com',
    });
  });

  test.each(Object.keys(settings))('without %s, the message names it', (name) => {
    const read = () => readConfig({ ...settings, [name]: '' });
    expect(read).toThrow(ConfigError);
    expect(read).toThrow(new RegExp(`^${name} must be set`));
  });

  test.each(Object.entries(settings))('%s alone is not enough', (name, value) => {
    expect(() => readConfig({ [name]: value })).toThrow(
      /^(OIDC_ISSUER|OIDC_CLIENT_ID) must be set/,
    );
  });

  test.each([
    ['OIDC_ISSUER', 'login.example.com'],
    ['OIDC_ISSUER', 'http://login.example.com'],
    ['OIDC_ISSUER', 'https://user:password@login.example.com'],
    ['OIDC_ISSUER', 'https://login.example.com/?a=b'],
    ['OIDC_ISSUER', 'https://login.example.com/.well-known/openid-configuration'],
    ['OIDC_NAME', 'a'.repeat(51)],
    ['OIDC_ALLOWLIST', 'private@example.com, private'],
    ['OIDC_ALLOWLIST', 'private@example.com,'],
    ['OIDC_ALLOWLIST', 'private@@example.com'],
    ['OIDC_ALLOWLIST', '@private.example'],
    ['APP_URL', 'cleffolio.example.com'],
    ['APP_URL', 'ftp://cleffolio.example.com'],
    ['APP_URL', 'https://cleffolio.example.com/music'],
    ['APP_URL', 'http://cleffolio.example.com'],
  ])('%s can’t be "%s", and the message names the setting but not an address', (name, value) => {
    const read = () => readConfig({ ...settings, [name]: value });
    expect(read).toThrow(ConfigError);
    expect(read).toThrow(new RegExp(`^${name} must `));
    expect(read).not.toThrow(/private/);
  });

  test('APP_URL can use HTTP if ALLOW_HTTP is on, or on the computer itself', () => {
    const read = (APP_URL: string, ALLOW_HTTP = '') =>
      readConfig({ ...settings, APP_URL, ALLOW_HTTP }).provider?.appUrl;
    expect(read('http://192.168.1.10:3000', 'true')).toBe('http://192.168.1.10:3000');
    expect(read('http://localhost:5173')).toBe('http://localhost:5173');
  });
});
