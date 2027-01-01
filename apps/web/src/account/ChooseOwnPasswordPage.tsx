import { changePassword } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ask, codeOf } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/Field.tsx';
import { EntryPage } from './EntryPage.tsx';
import { isReady, NewPasswordFields, noPassword } from './NewPasswordFields.tsx';
import { type Problem, ProblemNotice, problemOf } from './problems.tsx';
import { RefusedSignInNotice } from './RefusedSignInNotice.tsx';
import { useSession } from './session.ts';

/** For someone who signed in with a temporary password. The only other way on is to sign out. */
export function ChooseOwnPasswordPage() {
  const { t } = useTranslation();
  const { user, refresh, updateUser, signOut } = useSession();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState(noPassword);
  const [errors, setErrors] = useState<{ current?: string; new?: string }>({});
  const [problem, setProblem] = useState<Problem>();
  const [isBusy, setIsBusy] = useState(false);
  const currentInput = useRef<HTMLInputElement>(null);
  const newInput = useRef<HTMLInputElement>(null);

  const submit = async () => {
    if (isBusy) return;
    setProblem(undefined);
    if (currentPassword === '') {
      setErrors({ current: t('chooseOwnPassword.temporaryPasswordMissingError') });
      currentInput.current?.focus();
      return;
    }
    setErrors({});
    setIsBusy(true);
    const response = await ask((request) =>
      changePassword({ currentPassword, newPassword: password.text }, request),
    );
    if (response.status === 200) {
      updateUser(response.data);
      return;
    }
    switch (codeOf(response)) {
      case 'wrong_password':
        setErrors({ current: t('chooseOwnPassword.temporaryPasswordWrongError') });
        currentInput.current?.focus();
        break;
      case 'password_unchanged':
        setErrors({ new: t('chooseOwnPassword.newPasswordUnchangedError') });
        newInput.current?.focus();
        break;
      case 'unauthenticated':
        await refresh();
        break;
      default:
        setProblem(problemOf(response));
    }
    setIsBusy(false);
  };

  return (
    <EntryPage
      title={t('chooseOwnPassword.pageTitle')}
      intro={t('chooseOwnPassword.introText', { username: user.username })}
    >
      <RefusedSignInNotice />
      {problem && <ProblemNotice problem={problem} />}
      <form
        className="entry-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {/* Tells password managers whose password is changing. */}
        <input type="text" autoComplete="username" value={user.username} readOnly hidden />
        <Field
          ref={currentInput}
          label={t('chooseOwnPassword.temporaryPasswordLabel')}
          type="password"
          autoComplete="current-password"
          error={errors.current}
          value={currentPassword}
          onChange={(event) => {
            setCurrentPassword(event.target.value);
          }}
        />
        <NewPasswordFields
          ref={newInput}
          label={t('chooseOwnPassword.newPasswordLabel')}
          repeatLabel={t('chooseOwnPassword.repeatNewPasswordLabel')}
          error={errors.new}
          value={password}
          onChange={setPassword}
        />
        <Button type="submit" variant="primary" disabled={!isReady(password)}>
          {isBusy
            ? t('chooseOwnPassword.submitButtonWhileBusy')
            : t('chooseOwnPassword.submitButton')}
        </Button>
        <Button
          onClick={() => {
            void signOut().then(setProblem);
          }}
        >
          {t('common.signOutButton')}
        </Button>
      </form>
    </EntryPage>
  );
}
