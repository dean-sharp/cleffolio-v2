import type { SignInOptions } from '@cleffolio/contracts';
import { signIn } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Checkbox } from '../components/Checkbox.tsx';
import { Field } from '../components/Field.tsx';
import { Notice } from '../components/Notice.tsx';
import { EntryPage, HttpsNeeded, isHttpsMissing, ProviderSignIn } from './EntryPage.tsx';
import { type Problem, ProblemNotice, problemOf } from './problems.tsx';
import type { SignInReason } from './session.ts';

export function ReasonNotice({ reason }: { reason: SignInReason }) {
  switch (reason) {
    case 'session_ended':
      return <Notice title="You have been signed out">Sign in again to carry on.</Notice>;
    case 'already_set_up':
      return <Notice title="Cleffolio is already set up">Sign in with your account.</Notice>;
    case 'cookie_refused':
      return (
        <Notice tone="attention" title="Your browser didn’t keep you signed in">
          Open Cleffolio at its https:// address, and allow cookies for it. Then sign in again.
        </Notice>
      );
    default:
      return <ProblemNotice problem={reason} />;
  }
}

export function SignInPage({
  options,
  reason,
  onDone,
}: {
  options: SignInOptions;
  reason?: SignInReason | undefined;
  /** Looks up who is signed in now. The reason is for when that turns out to be nobody. */
  onDone: (reason: SignInReason) => Promise<unknown>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(true);
  const [errors, setErrors] = useState<{ username?: string; password?: string }>({});
  const [problem, setProblem] = useState<Problem>();
  const [isBusy, setIsBusy] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (isBusy) return;
    setProblem(undefined);
    // Sending these would count as a failed attempt.
    if (username.trim() === '') {
      setErrors({ username: 'Enter your username' });
      usernameInput.current?.focus();
      return;
    }
    if (password === '') {
      setErrors({ password: 'Enter your password' });
      passwordInput.current?.focus();
      return;
    }
    setErrors({});
    setIsBusy(true);
    const response = await ask((request) => signIn({ username, password, keepSignedIn }, request));
    if (response.status === 200) {
      await onDone('cookie_refused');
    } else {
      const found = problemOf(response);
      setProblem(found);
      if (found === 'wrong_credentials') {
        setPassword('');
        passwordInput.current?.focus();
      }
    }
    setIsBusy(false);
  };

  return (
    <EntryPage title="Sign in" intro="Use the account your admin set up for you.">
      {isHttpsMissing(options) ? (
        <HttpsNeeded />
      ) : (
        <>
          {problem ? (
            <ProblemNotice problem={problem} />
          ) : (
            reason && !isBusy && <ReasonNotice reason={reason} />
          )}
          <form
            className="entry-form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <Field
              ref={usernameInput}
              label="Username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              error={errors.username}
              value={username}
              onChange={(event) => {
                setUsername(event.target.value);
              }}
            />
            <Field
              ref={passwordInput}
              label="Password"
              type="password"
              autoComplete="current-password"
              error={errors.password}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
              }}
            />
            <Checkbox
              label="Keep me signed in"
              checked={keepSignedIn}
              onChange={(event) => {
                setKeepSignedIn(event.target.checked);
              }}
            />
            <Button type="submit" variant="primary">
              {isBusy ? 'Signing in…' : 'Sign in'}
            </Button>
          </form>
          <ProviderSignIn provider={options.provider} keepSignedIn={keepSignedIn} />
          <p className="entry-help">Forgotten your password? Ask your admin to reset it.</p>
        </>
      )}
    </EntryPage>
  );
}
