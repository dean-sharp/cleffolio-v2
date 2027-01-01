import type { TFunction } from 'i18next';
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { type Problem, problemOf } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { codeOf } from '../api.ts';
import { Notice } from '../components/Notice.tsx';
import enGB from '../messages/en-GB.json';

/** Why something on the users screens didn't work. */
export type UserProblem = keyof typeof enGB.userProblemNotices | Problem;

const isAboutUsers = (problem: UserProblem): problem is keyof typeof enGB.userProblemNotices =>
  Object.hasOwn(enGB.userProblemNotices, problem);

export const describeUserProblem = (t: TFunction, problem: UserProblem) =>
  isAboutUsers(problem)
    ? {
        title: t(`userProblemNotices.${problem}.title`),
        text: t(`userProblemNotices.${problem}.text`),
      }
    : { title: t(`problemNotices.${problem}.title`), text: t(`problemNotices.${problem}.text`) };

/** Scrolls to a notice when it appears, because what was pressed can be a long way below it. */
export function ScrolledTo({ children }: { children: ReactNode }) {
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    place.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  return <div ref={place}>{children}</div>;
}

export function UserProblemNotice({
  problem,
  displayName,
}: {
  problem: UserProblem;
  /** Whom it is about, where nothing around it says so. */
  displayName?: string | undefined;
}) {
  const { t } = useTranslation();
  const { title, text } = describeUserProblem(t, problem);
  return (
    <ScrolledTo>
      <Notice tone="attention" title={title}>
        {text}
        {displayName !== undefined && <p>{t('users.problemSubjectText', { displayName })}</p>}
      </Notice>
    </ScrolledTo>
  );
}

function userProblemOf(response: { data?: unknown }): UserProblem {
  const code = codeOf(response);
  switch (code) {
    case 'last_admin':
    case 'own_account':
      return code;
    case 'not_pending':
    case 'not_active':
    case 'not_disabled':
      return 'already_changed';
    default:
      return problemOf(response);
  }
}

/** Refusals that can be about the person who is signed in, rather than what they asked for. */
const aboutThemselves = new Set<string | undefined>([
  'unauthenticated',
  'account_pending',
  'password_change_required',
  'not_found',
]);

/**
 * Finds out why a request was refused. Gives nothing if the admin may not be here any more, because
 * asking who is signed in has then led to another screen, such as sign-in.
 */
export function useExplain() {
  const { refresh } = useSession();
  return useCallback(
    async (response: { data?: unknown }): Promise<UserProblem | undefined> => {
      const code = codeOf(response);
      if (!aboutThemselves.has(code)) return userProblemOf(response);
      const session = await refresh();
      if (session.step === 'failed') return session.problem;
      if (session.step !== 'signed-in') return undefined;
      const { role, status, mustChangePassword } = session.user;
      if (role !== 'admin' || status !== 'active' || mustChangePassword) return undefined;
      return code === 'not_found' ? 'user_gone' : 'other';
    },
    [refresh],
  );
}
