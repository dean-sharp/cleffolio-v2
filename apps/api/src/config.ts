import { isIP } from 'node:net';
import path from 'node:path';
import { field, fieldLimits } from '@cleffolio/contracts';
import type { DatabaseConfig } from '@cleffolio/db';

/** A setting is wrong. The message names it, and is for whoever runs the app. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

/** The household's OpenID Connect provider. */
export interface ProviderConfig {
  issuer: URL;
  clientId: string;
  clientSecret: string;
  /** For the button that leads to it. */
  name: string;
  /** Whose accounts don't have to wait for approval. In lower case. */
  allowlist: { emails: string[]; domains: string[] };
  /** Where people open the app, such as `https://cleffolio.example.com`. */
  appUrl: string;
}

export interface Config {
  host: string;
  port: number;
  /** The proxies whose forwarded headers are believed. None, unless configured. */
  trustedProxies: string[];
  /** Whether signing in works over plain HTTP, where others on the network could read it. */
  allowHttp: boolean;
  /** Null if people only sign in with passwords. */
  provider: ProviderConfig | null;
  dataFolder: string;
  database: DatabaseConfig;
}

/** `data` in the repository, unless `DATA_DIR` says otherwise. */
const defaultDataFolder = path.join(import.meta.dirname, '../../../data');

function readPort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || port > 65_535) {
    throw new ConfigError(`PORT must be a whole number up to 65535, but it is "${value}".`);
  }
  return port;
}

function readSwitch(name: string, value: string): boolean {
  if (value !== 'true' && value !== 'false') {
    throw new ConfigError(`${name} must be "true" or "false", but it is "${value}".`);
  }
  return value === 'true';
}

function isAddressOrRange(value: string): boolean {
  const [address = '', prefix, ...rest] = value.split('/');
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return false;
  if (prefix === undefined) return true;
  return (
    /^\d+$/.test(prefix) && Number(prefix) >= 1 && Number(prefix) <= (version === 4 ? 32 : 128)
  );
}

function readTrustedProxies(value: string): string[] {
  const proxies = value.split(',').map((proxy) => proxy.trim());
  const wrong = proxies.find((proxy) => !isAddressOrRange(proxy));
  if (wrong !== undefined) {
    throw new ConfigError(
      `TRUST_PROXY must list IP addresses or ranges, such as "172.18.0.0/16", separated by commas, but it has "${wrong}".`,
    );
  }
  return proxies;
}

function readDatabase(url: string | undefined, dataFolder: string): DatabaseConfig {
  if (!url) {
    return {
      type: 'sqlite',
      file: path.join(dataFolder, 'db/cleffolio.sqlite'),
      backupFolder: path.join(dataFolder, 'backups'),
    };
  }
  if (!URL.canParse(url) || !['postgres:', 'postgresql:'].includes(new URL(url).protocol)) {
    // Without the value, which can hold a password.
    throw new ConfigError(
      'DATABASE_URL must be a PostgreSQL connection string, such as "postgres://user:password@host:5432/cleffolio". Leave it empty to use SQLite.',
    );
  }
  return { type: 'postgres', connectionString: url };
}

const providerSettings = [
  'OIDC_ISSUER',
  'OIDC_CLIENT_ID',
  'OIDC_CLIENT_SECRET',
  'OIDC_NAME',
  'OIDC_ALLOWLIST',
  'APP_URL',
] as const;

function readIssuer(value: string): URL {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const isIssuer =
    url?.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !/[?#]/.test(value) &&
    !url.pathname.includes('/.well-known/');
  if (!isIssuer) {
    throw new ConfigError(
      'OIDC_ISSUER must be the provider’s own https:// address, such as "https://accounts.google.com", without "/.well-known/…" or anything after it.',
    );
  }
  return url;
}

function readAllowlist(value: string): ProviderConfig['allowlist'] {
  const emails: string[] = [];
  const domains: string[] = [];
  for (const [index, text] of value.split(',').entries()) {
    const entry = text.trim().toLowerCase();
    const isDomain = !entry.includes('@');
    if (!field.email.safeParse(isDomain ? `anyone@${entry}` : entry).success) {
      // Without the entry, because addresses don't belong in a log.
      throw new ConfigError(
        `OIDC_ALLOWLIST must list email addresses or domains, such as "anna@example.com, example.org", separated by commas, but number ${String(index + 1)} is neither.`,
      );
    }
    (isDomain ? domains : emails).push(entry);
  }
  return { emails, domains };
}

const isThisComputer = ({ hostname }: URL) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(hostname);

function readAppUrl(value: string, allowHttp: boolean): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.href !== `${url.origin}/`) {
    throw new ConfigError(
      'APP_URL must be the address where people open the app, such as "https://cleffolio.example.com", with nothing after it.',
    );
  }
  // Browsers treat the computer itself as secure, and keep the sign-in cookie there.
  if (url.protocol === 'http:' && !allowHttp && !isThisComputer(url)) {
    throw new ConfigError('APP_URL must start with https://, unless ALLOW_HTTP is "true".');
  }
  return url.origin;
}

function readProvider(env: NodeJS.ProcessEnv, allowHttp: boolean): ProviderConfig | null {
  const isSet = (name: string) => Boolean(env[name]?.trim());
  const found = providerSettings.find(isSet);
  if (!found) return null;
  const missing = providerSettings.find((name) => !isSet(name));
  if (missing) {
    throw new ConfigError(
      `${missing} must be set as well, because ${found} is. Signing in through a provider needs ${providerSettings.join(', ')}. To do without a provider, leave them all empty.`,
    );
  }
  const read = (name: (typeof providerSettings)[number]) => env[name]?.trim() ?? '';
  const name = field.displayName.safeParse(read('OIDC_NAME'));
  if (!name.success) {
    throw new ConfigError(
      `OIDC_NAME must be a name of up to ${String(fieldLimits.displayName.max)} characters, such as "Google", without line breaks.`,
    );
  }
  return {
    issuer: readIssuer(read('OIDC_ISSUER')),
    clientId: read('OIDC_CLIENT_ID'),
    clientSecret: read('OIDC_CLIENT_SECRET'),
    name: name.data,
    allowlist: readAllowlist(read('OIDC_ALLOWLIST')),
    appUrl: readAppUrl(read('APP_URL'), allowHttp),
  };
}

/** Reads the settings listed in `.env.example`. An empty variable counts as unset. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const dataFolder = path.resolve(env.DATA_DIR || defaultDataFolder);
  const allowHttp = readSwitch('ALLOW_HTTP', env.ALLOW_HTTP || 'false');
  return {
    host: env.HOST || '127.0.0.1',
    port: readPort(env.PORT || '3000'),
    trustedProxies: env.TRUST_PROXY ? readTrustedProxies(env.TRUST_PROXY) : [],
    allowHttp,
    provider: readProvider(env, allowHttp),
    dataFolder,
    database: readDatabase(env.DATABASE_URL, dataFolder),
  };
}
