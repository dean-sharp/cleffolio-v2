import { Notice } from '../components/Notice.tsx';
import { describeProblem } from './problems.tsx';
import { useSession } from './session.ts';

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
        You’re still signed in as {user.displayName}. To use a different account, sign out first.
      </Notice>
    </div>
  );
}
