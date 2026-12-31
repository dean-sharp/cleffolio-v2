import { isIP } from 'node:net';
import path from 'node:path';
import type { DatabaseConfig } from '@cleffolio/db';

/** A setting is wrong. The message names it, and is for whoever runs the app. */
export class ConfigError extends Error {
  override readonly name = 'ConfigError';
}

export interface Config {
  host: string;
  port: number;
  /** The proxies whose forwarded headers are believed. None, unless configured. */
  trustedProxies: string[];
  /** Whether signing in works over plain HTTP, where others on the network could read it. */
  allowHttp: boolean;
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

/** Reads the settings listed in `.env.example`. An empty variable counts as unset. */
export function readConfig(env: NodeJS.ProcessEnv): Config {
  const dataFolder = path.resolve(env.DATA_DIR || defaultDataFolder);
  return {
    host: env.HOST || '127.0.0.1',
    port: readPort(env.PORT || '3000'),
    trustedProxies: env.TRUST_PROXY ? readTrustedProxies(env.TRUST_PROXY) : [],
    allowHttp: readSwitch('ALLOW_HTTP', env.ALLOW_HTTP || 'false'),
    dataFolder,
    database: readDatabase(env.DATABASE_URL, dataFolder),
  };
}
