import { useState } from 'react';
import { Button } from '../components/Button.tsx';
import { Notice } from '../components/Notice.tsx';
import { EntryPage } from './EntryPage.tsx';
import { type Problem, ProblemNotice } from './problems.tsx';
import { RefusedSignInNotice } from './RefusedSignInNotice.tsx';
import { useSession } from './session.ts';

/** For someone whose account an admin hasn't approved yet. */
export function WaitingPage() {
  const { user, refresh, signOut } = useSession();
  const [outcome, setOutcome] = useState<Problem | 'still_waiting'>();
  const [isBusy, setIsBusy] = useState(false);

  const check = async () => {
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    // Once approved, this screen makes way for the app by itself.
    const session = await refresh();
    setOutcome(session.step === 'failed' ? session.problem : 'still_waiting');
    setIsBusy(false);
  };

  return (
    <EntryPage title="Nearly there" intro={`You signed in as ${user.email ?? user.username}.`}>
      <RefusedSignInNotice />
      <p>
        An admin needs to approve your account before you can use the library. Let them know you’re
        waiting, then check again.
      </p>
      {outcome === 'still_waiting' ? (
        <Notice title="Not approved yet">Your account is still waiting for an admin.</Notice>
      ) : (
        outcome && <ProblemNotice problem={outcome} />
      )}
      <Button variant="primary" onClick={() => void check()}>
        {isBusy ? 'Checking…' : 'Check again'}
      </Button>
      <Button
        onClick={() => {
          void signOut().then(setOutcome);
        }}
      >
        Use a different account
      </Button>
    </EntryPage>
  );
}
