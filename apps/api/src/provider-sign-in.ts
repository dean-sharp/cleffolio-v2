import {
  confirmWithProvider,
  finishProviderSignIn,
  linkProvider,
  notFoundBody,
  providerProblemParameter,
  providerReturnParameter,
  startProviderSignIn,
  type ProviderReturn,
  type ProviderSignInProblem,
} from '@cleffolio/contracts';
import type { Database } from '@cleffolio/db';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { ProviderConfig } from './config.ts';
import { checkCurrentPassword, wrongPasswordBody } from './me.ts';
import { createProviderUser, findProviderUser } from './provider-accounts.ts';
import { confirmationLimit, tripLimit, type ProviderTrips, type Trip } from './provider-trips.ts';
import { createProvider, isCancelled, type Challenge, type Provider } from './provider.ts';
import { signedInUser, type Sessions } from './sessions.ts';
import { tooManyAttemptsBody, type SignInLimits } from './sign-in-limits.ts';

/** Remembers a sign-in while the person is at the provider, in the browser that started it. */
export const startedCookie = 'cleffolio_provider';
const startedLifetime = tripLimit / 1000;

const started = z.object({
  state: z.string(),
  nonce: z.string(),
  codeVerifier: z.string(),
  keepSignedIn: z.boolean(),
  returnTo: z.string(),
  /** For someone who came from their settings, and isn't signing in. `ProviderTrips` has the rest. */
  isTrip: z.boolean(),
});
type Started = z.infer<typeof started>;

/** How far the provider's clock may be off. */
const clockTolerance = 60_000;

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

const unreachableBody = {
  code: 'provider_unreachable',
  message: 'The sign-in provider could not be reached',
} as const;

export function addProviderRoutes(
  app: FastifyInstance,
  {
    database,
    sessions,
    limits,
    trips,
    config,
    allowHttp,
  }: {
    database: Database;
    sessions: Sessions;
    limits: SignInLimits;
    trips: ProviderTrips;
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

  function remember(reply: FastifyReply, value: Started): void {
    reply.setCookie(startedCookie, Buffer.from(JSON.stringify(value)).toString('base64url'), {
      ...cookieOptions,
      maxAge: startedLifetime,
    });
  }

  /** The provider's address for someone who is signed in. Undefined if it can't be reached. */
  async function startTrip(
    request: FastifyRequest,
    reply: FastifyReply,
    provider: Provider,
    trip: Trip,
  ): Promise<string | undefined> {
    let started;
    try {
      const maxAge = trip.purpose === 'link' ? undefined : confirmationLimit / 1000;
      started = await provider.start(maxAge);
    } catch (error) {
      request.log.error({ err: error }, 'The sign-in provider could not be reached or used');
      return undefined;
    }
    const { address, ...challenge } = started;
    trips.start(challenge.state, trip);
    remember(reply, { ...challenge, keepSignedIn: false, returnTo: '/', isTrip: true });
    return address;
  }

  /** Links the provider or records the confirmation, or says why not. Never signs anyone in. */
  async function finishTrip(
    request: FastifyRequest,
    reply: FastifyReply,
    { provider, config }: { provider: Provider; config: ProviderConfig },
    challenge: Challenge,
  ): Promise<ProviderReturn> {
    const trip = trips.take(challenge.state);
    const user = await sessions.findUser(request, reply);
    const isSameSession =
      trip && user?.id === trip.userId && sessions.keyOf(request) === trip.sessionKey;
    if (!isSameSession || user.status !== 'active' || user.mustChangePassword) {
      return 'provider_expired';
    }

    const person = await provider.finish(new URL(request.url, config.appUrl).search, challenge);
    const { issuer, subject, signedInAt } = person;
    if (trip.purpose === 'link') {
      const linked = await database.identities.link(user.id, trip.passwordHash, {
        issuer,
        subject,
      });
      if (linked.ok) return 'linked';
      switch (linked.error) {
        case 'identity_taken':
          return 'provider_taken';
        case 'already_linked':
          return 'provider_already_linked';
        case 'password_changed':
          return 'provider_expired';
      }
    }

    const identity = await database.identities.find(issuer, subject);
    if (identity?.userId !== user.id) return 'provider_other_account';
    const isOld =
      signedInAt !== undefined && signedInAt < Date.now() - confirmationLimit - clockTolerance;
    if (isOld) return 'provider_not_recent';
    trips.confirm(trip.sessionKey);
    return `confirmed_${trip.purpose}`;
  }

  /** Signs the person in, or says why not. */
  async function finish(
    request: FastifyRequest,
    reply: Parameters<Sessions['start']>[1],
    { provider, config }: { provider: Provider; config: ProviderConfig },
    { keepSignedIn, state, nonce, codeVerifier }: Started,
  ): Promise<ProviderSignInProblem | undefined> {
    const query = new URL(request.url, config.appUrl).search;
    const person = await provider.finish(query, { state, nonce, codeVerifier });
    let user = await findProviderUser(database, person);
    if (!user) {
      const created = await createProviderUser(database, await person.describe(), config.allowlist);
      if (!created.ok) return created.error;
      user = created.user;
    }
    if (user.status === 'disabled') return 'account_disabled';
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
        remember(reply, {
          ...challenge,
          keepSignedIn: keepSignedIn === 'true',
          returnTo: page,
          isTrip: false,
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

      if (value.isTrip) {
        let result: ProviderReturn;
        try {
          result = await finishTrip(request, reply, { provider, config }, value);
        } catch (error) {
          result = isCancelled(error) ? 'provider_cancelled' : 'provider_failed';
          if (result === 'provider_failed') {
            request.log.error({ err: error }, 'Coming back from the provider to settings failed');
          }
        }
        return reply.redirect(`${config.appUrl}/settings?${providerReturnParameter}=${result}`);
      }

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

  server.route({
    ...linkProvider,
    onRequest: sessions.requireSignedIn,
    handler: async (request, reply) => {
      if (!provider) return reply.code(404).send(notFoundBody);
      const { id, passwordHash } = signedInUser(request);
      if ((await database.identities.listForUser(id)).length > 0) {
        return reply
          .code(409)
          .send({ code: 'provider_already_linked', message: 'A provider is linked already' });
      }
      // Every user has one or the other, so this only keeps the types honest.
      if (passwordHash === null) return reply.code(409).send(wrongPasswordBody);
      const { currentPassword } = request.body;
      const proof = await checkCurrentPassword(limits, request, passwordHash, currentPassword);
      if (proof === 'too_many_attempts') return reply.code(429).send(tooManyAttemptsBody);
      if (proof === 'wrong') return reply.code(409).send(wrongPasswordBody);

      const address = await startTrip(request, reply, provider, {
        purpose: 'link',
        userId: id,
        sessionKey: sessions.keyOf(request),
        passwordHash,
      });
      if (address === undefined) return reply.code(409).send(unreachableBody);
      return reply.send({ address });
    },
  });

  server.route({
    ...confirmWithProvider,
    onRequest: sessions.requireSignedIn,
    handler: async (request, reply) => {
      if (!provider) return reply.code(404).send(notFoundBody);
      const { id } = signedInUser(request);
      if ((await database.identities.listForUser(id)).length === 0) {
        return reply
          .code(409)
          .send({ code: 'provider_not_linked', message: 'No provider is linked' });
      }
      const address = await startTrip(request, reply, provider, {
        purpose: request.body.purpose,
        userId: id,
        sessionKey: sessions.keyOf(request),
      });
      if (address === undefined) return reply.code(409).send(unreachableBody);
      return reply.send({ address });
    },
  });
}
