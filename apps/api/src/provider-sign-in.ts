import {
  finishProviderSignIn,
  notFoundBody,
  providerProblemParameter,
  startProviderSignIn,
  type ProviderSignInProblem,
} from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ProviderConfig } from './config.ts';
import { createProviderUser, findProviderUser, updateProviderEmail } from './provider-accounts.ts';
import { createProvider, isCancelled, type Provider } from './provider.ts';
import type { Sessions } from './sessions.ts';

/** Remembers a sign-in while the person is at the provider, in the browser that started it. */
export const startedCookie = 'cleffolio_provider';
const startedLifetime = 10 * 60;

const started = z.object({
  state: z.string(),
  nonce: z.string(),
  codeVerifier: z.string(),
  keepSignedIn: z.boolean(),
  returnTo: z.string(),
});
type Started = z.infer<typeof started>;

/** Browsers drop a cookie of more than 4 KB, and this is most of it. */
const longestAddress = 2000;

/**
 * The full address of a page of the app, or of its first page if this isn't one. Full, because a path
 * such as `//example.com` would lead to another site.
 */
export function pageOfApp(address: string, appUrl: string): string {
  const firstPage = `${appUrl}/`;
  if (!URL.canParse(address, firstPage)) return firstPage;
  const { origin, pathname, href } = new URL(address, firstPage);
  // The API has no pages, and this route would send people round in circles.
  const isPage = origin === appUrl && !/^\/+api(\/|$)/i.test(pathname);
  return isPage && href.length <= longestAddress ? href : firstPage;
}

function withProblem(page: string, problem: ProviderSignInProblem): string {
  const url = new URL(page);
  url.search = `${url.search ? `${url.search}&` : '?'}${providerProblemParameter}=${problem}`;
  return url.href;
}

function readStarted({ cookies }: FastifyRequest): Started | undefined {
  try {
    const text = Buffer.from(cookies[startedCookie] ?? '', 'base64url').toString();
    return started.safeParse(JSON.parse(text)).data;
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

export function addProviderRoutes(
  app: FastifyInstance,
  {
    database,
    sessions,
    config,
    allowHttp,
  }: {
    database: Database;
    sessions: Sessions;
    config: ProviderConfig | null;
    allowHttp: boolean;
  },
): void {
  const server = app.withTypeProvider<ZodTypeProvider>();
  const provider = config && createProvider(config);
  const cookieOptions = {
    path: startProviderSignIn.url,
    httpOnly: true,
    // Not `strict`, which would leave the cookie out when the provider sends the person back.
    sameSite: 'lax',
    secure: !allowHttp,
  } as const;

  /** Signs the person in, or says why not. */
  async function finish(
    request: FastifyRequest,
    reply: Parameters<Sessions['start']>[1],
    { provider, config }: { provider: Provider; config: ProviderConfig },
    { keepSignedIn, ...challenge }: Started,
  ): Promise<ProviderSignInProblem | undefined> {
    const query = new URL(request.url, config.appUrl).search;
    const person = await provider.finish(query, challenge);
    let user = await findProviderUser(database, person);
    if (!user) {
      const created = await createProviderUser(database, person, config.allowlist);
      if (!created.ok) return created.error;
      user = created.user;
    }
    if (user.status === 'disabled') return 'account_disabled';
    await updateProviderEmail(database, user, person);
    const isStarted = await sessions.start(request, reply, user, keepSignedIn);
    return isStarted ? undefined : 'provider_failed';
  }

  server.route({
    ...startProviderSignIn,
    handler: async (request, reply) => {
      if (!provider) return reply.code(404).send(notFoundBody);
      const { keepSignedIn, returnTo = '/' } = request.query;
      const page = pageOfApp(returnTo, config.appUrl);
      try {
        const { address, ...challenge } = await provider.start();
        const value: Started = {
          ...challenge,
          keepSignedIn: keepSignedIn === 'true',
          returnTo: page,
        };
        reply.setCookie(startedCookie, Buffer.from(JSON.stringify(value)).toString('base64url'), {
          ...cookieOptions,
          maxAge: startedLifetime,
        });
        return await reply.redirect(address);
      } catch (error) {
        request.log.error({ err: error }, 'The sign-in provider could not be reached or used');
        return reply.redirect(withProblem(page, 'provider_unreachable'));
      }
    },
  });

  server.route({
    ...finishProviderSignIn,
    handler: async (request, reply) => {
      if (!provider) return reply.code(404).send(notFoundBody);
      const value = readStarted(request);
      reply.clearCookie(startedCookie, cookieOptions);
      if (!value) return reply.redirect(withProblem(`${config.appUrl}/`, 'provider_expired'));

      // Checked again, because a cookie can be changed.
      const page = pageOfApp(value.returnTo, config.appUrl);
      let problem: ProviderSignInProblem | undefined;
      try {
        problem = await finish(request, reply, { provider, config }, value);
      } catch (error) {
        problem = isCancelled(error) ? 'provider_cancelled' : 'provider_failed';
        // Someone at the provider can't do anything with an error, so they go back to the app.
        if (problem === 'provider_failed') {
          request.log.error({ err: error }, 'Signing in through the provider failed');
        }
      }
      return reply.redirect(problem ? withProblem(page, problem) : page);
    },
  });
}
