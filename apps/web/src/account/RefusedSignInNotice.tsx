import type { ProviderSignInProblem } from '@cleffolio/contracts';
import { Notice } from '../components/Notice.tsx';
import { describeProblem } from './problems.tsx';
import { useSession } from './session.ts';

/** What to do about each, for someone who doesn't have the sign-in screen in front of them. */
const advice: Record<ProviderSignInProblem, string> = {
  provider_cancelled: 'To try again, sign out first.',
  provider_unreachable:
    'To try again, wait a few minutes and sign out first. If it keeps happening, tell whoever looks after Cleffolio.',
  provider_failed:
    'To try again, sign out first. If it keeps happening, tell whoever looks after Cleffolio.',
  provider_expired: 'To try again, sign out first.',
  email_in_use:
    'If that is the account with your email address, link the provider in settings. If not, sign out, sign in to the one that is, and link it there.',
  account_disabled:
    'The account you chose at the provider is the one that is off. Ask your admin to turn it on again.',
};

/**
 * For someone who tried to sign in through the provider while this browser was signed in already, such
 * as from a sign-in screen left open in another tab. They are in the app, but not because of that.
 */
export function RefusedSignInNotice() {
  const { user, refusedSignIn, dismissRefusedSignIn } = useSession();
  if (!refusedSignIn) return null;
  return (
    <div className="refused-sign-in">
      <Notice
        tone="attention"
        title={describeProblem(refusedSignIn).title}
        onDismiss={dismissRefusedSignIn}
      >
        You’re still signed in as {user.displayName}. {advice[refusedSignIn]}
      </Notice>
    </div>
  );
}
