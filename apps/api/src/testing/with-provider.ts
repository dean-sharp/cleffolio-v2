import { expect, vi } from 'vitest';
import type { ProviderConfig } from '../config.ts';
import { start } from './client.ts';
import { createTestProvider, type Faults, type TestPerson } from './provider.ts';

export const appUrl = 'https://cleffolio.test';

export const config: ProviderConfig = {
  issuer: new URL('https://provider.test'),
  clientId: 'cleffolio',
  clientSecret: 'a secret: 100%',
  name: 'Our house',
  allowlist: { emails: ['anna@example.com'], domains: ['allowed.example'] },
  appUrl,
};

export const anna: TestPerson = {
  sub: 'subject-anna',
  email: 'Anna@example.com',
  email_verified: true,
  name: 'Anna Berg',
  preferred_username: 'anna',
};
export const ben: TestPerson = {
  sub: 'subject-ben',
  email: 'ben@other.example',
  email_verified: true,
  name: 'Ben',
  preferred_username: 'ben',
};

export type ProviderOptions = Partial<Parameters<typeof createTestProvider>[0]>;

/** The app and a provider, which gets every request that would otherwise leave this computer. */
export async function startWithProvider(options: ProviderOptions = {}) {
  const provider = createTestProvider({
    ...config,
    issuer: config.issuer.href,
    ...options,
  });
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation((input, init) => provider.handle(new Request(input, init)));
  const started = await start({ provider: config });
  const { client } = started;

  const leave = async (query = 'keepSignedIn=true') => {
    const response = await client.get(`/api/v1/auth/provider?${query}`);
    expect(response.statusCode).toBe(302);
    return response.headers.location ?? '';
  };
  const comeBack = async (address: string) => {
    const response = await client.get(address.replace(appUrl, ''));
    expect(response.statusCode).toBe(302);
    return response;
  };
  const signIn = async (person: TestPerson, faults?: Faults, query?: string) =>
    comeBack(provider.approve(await leave(query), person, faults));
  return { ...started, provider, fetched, leave, comeBack, signIn };
}
