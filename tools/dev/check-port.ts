import { createServer } from 'node:net';
import path from 'node:path';

/** Why the API can't use the address, or undefined if it can. */
export function portProblem(host: string, port: number): Promise<string | undefined> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      const reason = error.code === 'EADDRINUSE' ? 'is already in use' : `can't be used`;
      resolve(
        `Port ${String(port)} on ${host} ${reason} (${error.code ?? error.message}). The API needs it. Stop the other program first: it may be another checkout's \`pnpm dev\`.`,
      );
    });
    server.listen({ host, port }, () => {
      server.close(() => {
        resolve(undefined);
      });
    });
  });
}

// Checked before anything starts. If only the API stopped, the web app would carry on and send its
// requests to whichever program has the port. The address is the one in apps/api/src/dev.ts.
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const problem = await portProblem('127.0.0.1', 3000);
  if (problem) {
    console.error(problem);
    process.exitCode = 1;
  }
}
