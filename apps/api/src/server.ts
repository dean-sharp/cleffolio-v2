import Fastify, { type FastifyInstance } from 'fastify';

/** Placeholder with no routes yet, so every path returns Fastify's JSON 404. */
export function buildServer(): FastifyInstance {
  return Fastify();
}

export async function startServer(host: string, port: number): Promise<FastifyInstance> {
  const server = buildServer();
  const address = await server.listen({ host, port });
  console.log(`API listening on ${address}`);
  return server;
}
