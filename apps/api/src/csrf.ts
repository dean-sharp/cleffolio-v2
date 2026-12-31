import type { ErrorResponse } from '@cleffolio/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

const readOnlyMethods = ['GET', 'HEAD', 'OPTIONS'];

/**
 * Whether the browser says that a page of this app made the request. A page can't set or change
 * either header, so another site can't pretend.
 */
function isFromThisApp({ headers, host }: FastifyRequest): boolean {
  const site = headers['sec-fetch-site'];
  if (site !== undefined) return site === 'same-origin';
  // Browsers leave the first header out over plain HTTP, except on the computer itself. They send
  // this one with every change. Only the host is compared, because the app may not know that a proxy
  // in front of it uses HTTPS.
  const { origin } = headers;
  return (
    origin !== undefined && URL.canParse(origin) && new URL(origin).host === host.toLowerCase()
  );
}

/**
 * Refuses a change that didn't come from the app itself, because the browser adds the session cookie
 * whoever caused the request. A request with neither header is refused too.
 */
export async function refuseOtherSites(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (readOnlyMethods.includes(request.method) || request.is404 || isFromThisApp(request)) return;
  const body: ErrorResponse = {
    code: 'csrf_failed',
    message: 'The request did not come from Cleffolio itself',
  };
  await reply.code(403).send(body);
}
