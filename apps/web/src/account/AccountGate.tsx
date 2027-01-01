import {
  providerProblemParameter,
  providerSignInProblem,
  type CurrentUser,
} from '@cleffolio/contracts';
import { signOut as sendSignOut } from '@cleffolio/api-client';
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { ChooseOwnPasswordPage } from './ChooseOwnPasswordPage.tsx';
import { EntryPage, LoadingPage } from './EntryPage.tsx';
import { problemOf } from './problems.tsx';
import {
  findProviderProblem,
  findSession,
  SessionContext,
  type Session,
  type SessionState,
  type SignInReason,
  withoutParameter,
} from './session.ts';
import { SetUpPage } from './SetUpPage.tsx';
import { SignInPage } from './SignInPage.tsx';
import { WaitingPage } from './WaitingPage.tsx';

/**
 * Shows the app only to someone who may use it, and otherwise the screen that gets them there. The
 * address stays the same, so afterwards they are on the page they asked for.
 */
export function AccountGate() {
  const { t } = useTranslation();
  const [state, setState] = useState<SessionState>({ step: 'loading' });
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  /** Kept, because the effect below takes it out of the address. */
  const [providerProblem] = useState(() => findProviderProblem(search));
  /** Counts what may change the state, so that a slow answer can't undo something newer. */
  const latest = useRef(0);

  const refresh = useCallback(async (reason?: SignInReason): Promise<SessionState> => {
    latest.current += 1;
    const turn = latest.current;
    const next = await findSession();
    if (turn !== latest.current) return next;
    setState((current) => {
      const wasSignedIn = current.step === 'signed-in';
      // A lost connection is no reason to take away the page someone is using.
      if (next.step === 'failed' && wasSignedIn) return current;
      if (next.step === 'signed-in') {
        if (!wasSignedIn) {
          return { ...next, refusedSignIn: providerSignInProblem.safeParse(reason).data };
        }
        // Someone else may have signed in since, such as in another tab. It isn't about them.
        const isSamePerson = current.user.id === next.user.id;
        return { ...next, refusedSignIn: isSamePerson ? current.refusedSignIn : undefined };
      }
      if (next.step === 'failed') return next;
      return { ...next, reason: wasSignedIn ? 'session_ended' : reason };
    });
    return next;
  }, []);

  useEffect(() => {
    void refresh(providerProblem);
  }, [refresh, providerProblem]);

  // Otherwise the message would come back with a bookmark, or when the page is loaded again.
  useEffect(() => {
    const rest = withoutParameter(search, providerProblemParameter);
    if (rest !== search) void navigate({ pathname, search: rest, hash }, { replace: true });
  }, [navigate, pathname, search, hash]);

  // A session can end while the app is open. There is no timer, because asking counts as using the
  // session, and would keep it from ever ending.
  const isSignedIn = state.step === 'signed-in';
  const checkedPath = useRef(pathname);
  useEffect(() => {
    if (checkedPath.current === pathname) return;
    checkedPath.current = pathname;
    if (isSignedIn) void refresh();
  }, [pathname, isSignedIn, refresh]);
  useEffect(() => {
    if (!isSignedIn) return;
    const check = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
    };
  }, [isSignedIn, refresh]);

  const isInApp =
    state.step === 'signed-in' && state.user.status !== 'pending' && !state.user.mustChangePassword;
  // Getting in doesn't change the address, so the shell doesn't see a new page to move focus to.
  // Someone who was signed in already hasn't seen another screen, and starts at the top as usual.
  const hasSeenOtherScreen = useRef(false);
  useEffect(() => {
    if (state.step === 'loading') return;
    if (isInApp && hasSeenOtherScreen.current) {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
    hasSeenOtherScreen.current = !isInApp;
  }, [state.step, isInApp]);

  // The screens for nobody in particular match the device.
  const theme = state.step === 'signed-in' ? state.user.theme : 'device';
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const updateUser = useCallback((user: CurrentUser) => {
    latest.current += 1;
    // Not after signing out, which a slow answer would undo.
    setState((current) =>
      current.step === 'signed-in' && current.user.id === user.id
        ? { step: 'signed-in', user }
        : current,
    );
  }, []);

  const dismissRefusedSignIn = useCallback(() => {
    setState((current) =>
      current.step === 'signed-in' ? { ...current, refusedSignIn: undefined } : current,
    );
  }, []);

  const signOut = useCallback(async () => {
    const response = await ask(sendSignOut);
    if (response.status !== 204) return problemOf(response);
    latest.current += 1;
    setState({ step: 'loading' });
    // The next person may not be the same one, so they start at the beginning.
    await navigate('/');
    await refresh();
    return undefined;
  }, [navigate, refresh]);

  const user = state.step === 'signed-in' ? state.user : undefined;
  const refusedSignIn = state.step === 'signed-in' ? state.refusedSignIn : undefined;
  const session = useMemo<Session | null>(
    () =>
      user ? { user, refresh, updateUser, refusedSignIn, dismissRefusedSignIn, signOut } : null,
    [user, refresh, updateUser, refusedSignIn, dismissRefusedSignIn, signOut],
  );

  if (state.step === 'loading') return <LoadingPage />;
  if (state.step === 'failed') {
    const { problem } = state;
    return (
      <EntryPage
        title={t(`problemNotices.${problem}.title`)}
        intro={t(`problemNotices.${problem}.text`)}
      >
        <Button
          variant="primary"
          onClick={() => {
            setState({ step: 'loading' });
            void refresh();
          }}
        >
          {t('common.tryAgainButton')}
        </Button>
      </EntryPage>
    );
  }
  if (state.step === 'signed-out') {
    const { options, reason } = state;
    return options.needsSetup ? (
      <SetUpPage options={options} reason={reason} onDone={refresh} />
    ) : (
      <SignInPage options={options} reason={reason} onDone={refresh} />
    );
  }

  // The key starts the pages afresh if someone else has signed in, such as in another tab.
  return (
    <SessionContext value={session}>
      <Fragment key={state.user.id}>
        {state.user.status === 'pending' ? (
          <WaitingPage />
        ) : state.user.mustChangePassword ? (
          <ChooseOwnPasswordPage />
        ) : (
          <Outlet />
        )}
      </Fragment>
    </SessionContext>
  );
}
