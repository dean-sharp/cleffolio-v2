import { fieldProblemOf, setUp as setUpRoute, type SignInOptions } from '@cleffolio/contracts';
import { setUp } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ask, codeOf } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/Field.tsx';
import { describeFieldProblem } from '../messages/field-problems.ts';
import { EntryPage, HttpsNeeded, isHttpsMissing, ProviderSignIn } from './EntryPage.tsx';
import { isReady, NewPasswordFields, noPassword } from './NewPasswordFields.tsx';
import { type Problem, ProblemNotice, problemOf } from './problems.tsx';
import type { SignInReason } from './session.ts';
import { ReasonNotice } from './SignInPage.tsx';

export function SetUpPage({
  options,
  reason,
  onDone,
}: {
  options: SignInOptions;
  reason?: SignInReason | undefined;
  /** Looks up who is signed in now. The reason is for when that turns out to be nobody. */
  onDone: (reason: SignInReason) => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(noPassword);
  const [errors, setErrors] = useState<{ username?: string; email?: string }>({});
  const [problem, setProblem] = useState<Problem>();
  const [isBusy, setIsBusy] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (isBusy) return;
    setProblem(undefined);
    const body = { username, email, password: password.text };
    const { error } = setUpRoute.schema.body.safeParse(body);
    const errorOf = (name: string) => {
      const issue = error?.issues.find(({ path }) => path[0] === name);
      const broken = issue && fieldProblemOf(issue);
      return broken && describeFieldProblem(t, broken);
    };
    const found = { username: errorOf('username'), email: errorOf('email') };
    setErrors({
      ...(found.username && { username: found.username }),
      ...(found.email && { email: found.email }),
    });
    if (found.username || found.email) {
      (found.username ? usernameInput : emailInput).current?.focus();
      return;
    }
    setIsBusy(true);
    const response = await ask((request) => setUp(body, request));
    if (response.status === 201) await onDone('cookie_refused');
    else if (codeOf(response) === 'already_set_up') await onDone('already_set_up');
    else setProblem(problemOf(response));
    setIsBusy(false);
  };

  return (
    <EntryPage title={t('setUp.pageTitle')} intro={t('setUp.introText')}>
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
              label={t('setUp.usernameLabel')}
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
              ref={emailInput}
              label={t('setUp.emailLabel')}
              type="email"
              autoComplete="email"
              placeholder={t('setUp.emailPlaceholder')}
              error={errors.email}
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
              }}
            />
            <NewPasswordFields
              label={t('setUp.passwordLabel')}
              repeatLabel={t('setUp.repeatPasswordLabel')}
              value={password}
              onChange={setPassword}
            />
            <Button type="submit" variant="primary" disabled={!isReady(password)}>
              {isBusy ? t('setUp.submitButtonWhileBusy') : t('setUp.submitButton')}
            </Button>
          </form>
          {/* As with a password, whoever sets the app up stays signed in. */}
          <ProviderSignIn provider={options.provider} keepSignedIn />
        </>
      )}
    </EntryPage>
  );
}
