import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * Throws unless the folder can be written to. It writes a file, because permissions alone don't show
 * that a disk is full.
 */
export async function checkWritable(folder: string): Promise<void> {
  const file = path.join(folder, `.write-check-${randomUUID()}`);
  try {
    await writeFile(file, 'x');
  } finally {
    await rm(file, { force: true });
  }
}

export async function prepareDataFolder(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true });
  await checkWritable(folder);
}
