import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { openDatabase, type Database } from '@cleffolio/db';
import type { FastifyInstance } from 'fastify';
import { onTestFinished } from 'vitest';
import { buildServer, type ServerOptions } from '../server.ts';

/** What a browser sends with a request from the app's own pages. A change is refused without it. */
export const sameOrigin = { 'sec-fetch-site': 'same-origin' };

export interface TestServer {
  server: FastifyInstance;
  database: Database;
  dataFolder: string;
  /** Everything logged so far, one JSON line each. */
  log: string[];
}

export function createFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), 'cleffolio-api-'));
  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  return folder;
}

/** Stands in for the result of `pnpm build`. */
export function createWebFolder(): string {
  const folder = createFolder();
  mkdirSync(path.join(folder, 'assets'));
  writeFileSync(path.join(folder, 'index.html'), '<title>Cleffolio</title>');
  writeFileSync(path.join(folder, 'assets/app.js'), 'export {};');
  return folder;
}

/** The whole server with a real SQLite database, removed when the test ends. */
export async function createTestServer(options: Partial<ServerOptions> = {}): Promise<TestServer> {
  const dataFolder = createFolder();
  const database = await openDatabase({
    type: 'sqlite',
    file: path.join(dataFolder, 'db/cleffolio.sqlite'),
    backupFolder: path.join(dataFolder, 'backups'),
  });
  const log: string[] = [];
  const server = await buildServer({
    database,
    dataFolder,
    // Not the default, which has the web app in it or not, depending on who built it.
    webFolder: path.join(dataFolder, 'no-web-app'),
    logStream: { write: (line) => log.push(line) },
    ...options,
  });
  onTestFinished(async () => {
    await server.close();
    await database.close();
  });
  return { server, database, dataFolder, log };
}
