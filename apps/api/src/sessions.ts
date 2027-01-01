import { createHash, randomBytes } from 'node:crypto';
import { notFoundBody, type ErrorResponse } from '@cleffolio/contracts';
import type { Database, User } from '@cleffolio/db';
import type { FastifyReply, FastifyRequest } from 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by the guards. Read it with `signedInUser`. */
    user: User | null;
  }
}

export const sessionCookie = 'cleffolio_session';

const minute = 60_000;
const hour = 60 * minute;
/** With "Keep me signed in": how long a session lasts without use. */
const idleLimit = 30 * 24 * hour;
/** Without it: how long after signing in the session ends, if the browser hasn't closed by then. */
const fixedLimit = 12 * hour;
/** How much use goes unrecorded, so that a page with many requests doesn't write for each of them. */
const recordUseEvery = minute;

const fromNow = (milliseconds: number) => new Date(Date.now() + milliseconds).toISOString();

/** A fast hash is enough, because a token is random and far too long to guess. */
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export const unauthenticatedBody = {
  code: 'unauthenticated',
  message: 'Nobody is signed in',
} as const;

/** The user that a guard let through. */
export function signedInUser({ user }: FastifyRequest): User {
  if (!user) throw new Error('The route has no guard');
  return user;
}

export type Sessions = ReturnType<typeof createSessions>;

export function createSessions(database: Database, { allowHttp }: { allowHttp: boolean }) {
  const cookieOptions = {
    path: '/',
    httpOnly: true,
    // Not `strict`, which would leave the cookie out when a sign-in provider sends the user back.
    sameSite: 'lax',
    secure: !allowHttp,
  } as const;

  function sendCookie(reply: FastifyReply, token: string, staysSignedIn: boolean): void {
    // Without `maxAge`, the cookie ends with the browser.
    const lifetime = staysSignedIn && { maxAge: idleLimit / 1000 };
    reply.setCookie(sessionCookie, token, { ...cookieOptions, ...lifetime });
  }

  async function end(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.cookies[sessionCookie];
    if (token) await database.sessions.delete(hashToken(token));
    reply.clearCookie(sessionCookie, cookieOptions);
  }

  /** The user whose session this is, if it hasn't ended. Counts as using it. */
  async function findUser(request: FastifyRequest, reply: FastifyReply): Promise<User | undefined> {
    const token = request.cookies[sessionCookie];
    if (!token) return undefined;
    const tokenHash = hashToken(token);
    const session = await database.sessions.find(tokenHash);
    const user = session && (await database.users.find(session.userId));
    if (!user || user.status === 'disabled') return undefined;

    const unused = idleLimit - (Date.parse(session.expiresAt) - Date.now());
    if (session.staysSignedIn && unused >= recordUseEvery) {
      await database.sessions.extend(tokenHash, fromNow(idleLimit));
      // The browser counts the 30 days as well.
      sendCookie(reply, token, true);
    }
    return user;
  }

  /**
   * Lets in anyone who is signed in, even while they wait for approval or have a temporary password.
   * Few routes should.
   */
  async function requireSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    request.user = (await findUser(request, reply)) ?? null;
    if (request.user) return;
    await reply.code(401).send(unauthenticatedBody);
  }

  /** Also lets in someone with a temporary password. Only for the route that replaces it. */
  async function requireApproved(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireSession(request, reply);
    if (request.user?.status !== 'pending') return;
    const body: ErrorResponse = {
      code: 'account_pending',
      message: 'An admin has not approved this account yet',
    };
    await reply.code(403).send(body);
  }

  async function requireSignedIn(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireApproved(request, reply);
    if (reply.sent || !signedInUser(request).mustChangePassword) return;
    const body: ErrorResponse = {
      code: 'password_change_required',
      message: 'The temporary password has to be changed first',
    };
    await reply.code(403).send(body);
  }

  async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await requireSignedIn(request, reply);
    if (reply.sent || signedInUser(request).role === 'admin') return;
    await reply.code(404).send(notFoundBody);
  }

  return {
    /**
     * Signs the user in, in place of anyone who was signed in here before. Gives false, and signs
     * nobody in, if their password was changed, or they were disabled or deleted, after `user` was
     * read.
     */
    async start(
      request: FastifyRequest,
      reply: FastifyReply,
      user: User,
      staysSignedIn: boolean,
    ): Promise<boolean> {
      await database.sessions.deleteExpired();
      const token = randomBytes(32).toString('base64url');
      const tokenHash = hashToken(token);
      try {
        await database.sessions.create({
          tokenHash,
          userId: user.id,
          staysSignedIn,
          expiresAt: fromNow(staysSignedIn ? idleLimit : fixedLimit),
        });
      } catch (error) {
        // A session needs its user, so this is what happens if they were deleted in the meantime.
        if (await database.users.find(user.id)) throw error;
        return false;
      }
      // Only now, because changing a password or disabling someone ends the sessions that exist by
      // then. Checked any earlier, one started just before could be missed by both.
      const current = await database.users.find(user.id);
      if (current?.passwordHash !== user.passwordHash || current.status === 'disabled') {
        await database.sessions.delete(tokenHash);
        return false;
      }
      await end(request, reply);
      sendCookie(reply, token, staysSignedIn);
      return true;
    },

    end,

    findUser,

    /** Tells one session from another, without being any use for signing in. */
    keyOf: ({ cookies }: FastifyRequest): string => hashToken(cookies[sessionCookie] ?? ''),

    /** Ends all of the user's sessions except the one that made this request. */
    async endOthers(request: FastifyRequest, userId: string): Promise<void> {
      const token = request.cookies[sessionCookie];
      await database.sessions.deleteForUser(userId, token && hashToken(token));
    },

    /**
     * Guards, to use as a route's `onRequest`. That comes before the request is validated, so someone
     * who isn't let in can't learn anything from a 400.
     */
    requireSession,
    requireApproved,
    requireSignedIn,
    requireAdmin,
  };
}
