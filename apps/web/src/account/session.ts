import {
  providerProblemParameter,
  providerSignInProblem,
  type CurrentUser,
  type ProviderSignInProblem,
  type SignInOptions,
} from '@cleffolio/contracts';
import { getCurrentUser, getSignInOptions } from '@cleffolio/api-client';
import { createContext, useContext } from 'react';
import { ask } from '../api.ts';
import { problemOf, type Problem } from './problems.tsx';

/** Why someone is looking at the sign-in screen, when they may not expect it. */
export type SignInReason =
  'session_ended' | 'already_set_up' | 'cookie_refused' | ProviderSignInProblem;

/** Why the server sent someone back from the provider, from the query of the page. */
export const findProviderProblem = (search: string): ProviderSignInProblem | undefined =>
  providerSignInProblem.safeParse(new URLSearchParams(search).get(providerProblemParameter)).data;

/** The query without the problem. The rest stays exactly as it was. */
export function withoutProviderProblem(search: string): string {
  const parts = search.replace(/^\?/, '').split('&');
  const rest = parts.filter((part) => part.split('=')[0] !== providerProblemParameter).join('&');
  return rest && `?${rest}`;
}

export type SessionState =
  | { step: 'loading' }
  | { step: 'failed'; problem: Problem }
  | { step: 'signed-out'; options: SignInOptions; reason?: SignInReason | undefined }
  | {
      step: 'signed-in';
      user: CurrentUser;
      /** Why signing in through the provider just failed, for someone who was signed in all along. */
      refusedSignIn?: ProviderSignInProblem | undefined;
    };

/** Asks the server who is signed in and, if nobody is, how to get in. */
export async function findSession(): Promise<Exclude<SessionState, { step: 'loading' }>> {
  const me = await ask(getCurrentUser);
  if (me.status === 200) return { step: 'signed-in', user: me.data };
  if (me.status !== 401) return { step: 'failed', problem: problemOf(me) };
  const options = await ask(getSignInOptions);
  if (options.status !== 200) return { step: 'failed', problem: problemOf(options) };
  return { step: 'signed-out', options: options.data };
}

export interface Session {
  user: CurrentUser;
  /**
   * Asks the server again. Call it after a 401, which leads to the sign-in screen. The page stays as
   * it is if the server can't be reached.
   */
  refresh: () => Promise<SessionState>;
  /** Replaces the user with what the server gave after a change. */
  updateUser: (user: CurrentUser) => void;
  refusedSignIn: ProviderSignInProblem | undefined;
  dismissRefusedSignIn: () => void;
  /** Gives the problem if it didn't work. */
  signOut: () => Promise<Problem | undefined>;
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('Only pages inside AccountGate have a session');
  return session;
}
