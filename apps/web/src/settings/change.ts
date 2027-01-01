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
    } else if (!onRefused?.(code)) {
      setProblem(problemOf(response));
    }
    setIsBusy(false);
  };

  return { isBusy, problem, send };
}
