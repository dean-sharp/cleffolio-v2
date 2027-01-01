import { useState } from 'react';
import { ask, codeOf } from '../api.ts';
import { type Problem, problemOf } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';

/** Refusals that mean this person may not be here any more, which asking who is signed in finds out. */
const aboutSession = new Set<string | undefined>([
  'unauthenticated',
  'account_pending',
  'password_change_required',
]);

/** Refusals that mean the account isn't what the page shows, such as after a change in another tab. */
const aboutAccount = new Set<string | undefined>([
  'wrong_password',
  'sign_in_again',
  'provider_not_linked',
  'provider_already_linked',
  'last_sign_in_method',
]);

/** Sends a change from a dialog, and keeps what the dialog has to show about it. */
export function useChange() {
  const { refresh } = useSession();
  const [isBusy, setIsBusy] = useState(false);
  const [problem, setProblem] = useState<Problem>();

  /** `onRefused` gives true for a code that it shows itself. The rest become the `problem`. */
  const send = async <Response extends { status: number; data: unknown }>(
    request: (options: RequestInit) => Promise<Response>,
    onDone: (data: Extract<Response, { status: 200 }>['data']) => void,
    onRefused?: (code: string | undefined) => boolean,
  ): Promise<void> => {
    if (isBusy) return;
    setProblem(undefined);
    setIsBusy(true);
    const response = await ask(request);
    if (response.status === 200) {
      onDone((response as Extract<Response, { status: 200 }>).data);
      return;
    }
    const code = codeOf(response);
    if (aboutSession.has(code)) {
      const session = await refresh();
      setProblem(session.step === 'failed' ? session.problem : 'other');
    } else {
      if (aboutAccount.has(code)) await refresh();
      if (!onRefused?.(code)) setProblem(problemOf(response));
    }
    setIsBusy(false);
  };

  /** Leaves the app for the provider. */
  const leaveFor = (address: string) => {
    // Coming back with the browser's Back button can show the page just as it was left.
    window.addEventListener(
      'pageshow',
      () => {
        setIsBusy(false);
      },
      { once: true },
    );
    window.location.assign(address);
  };

  return { isBusy, problem, send, leaveFor };
}
