import { changeEmail as changeEmailRoute, fieldProblemOf } from '@cleffolio/contracts';
import { changeEmail } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../account/session.ts';
import { Field } from '../components/Field.tsx';
import { describeFieldProblem } from '../messages/field-problems.ts';
import { useChange } from './change.ts';
import { CurrentPasswordField, SettingsDialog } from './SettingsDialog.tsx';
import { SignInAgainDialog } from './SignInAgainDialog.tsx';

export function ChangeEmailDialog({
  providerName,
  hasConfirmed,
  onDone,
  onClose,
}: {
  providerName: string;
  /** Whether someone without a password has just signed in through the provider again. */
  hasConfirmed: boolean;
  onDone: (email: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { user, updateUser } = useSession();
  const { isBusy, problem, send } = useChange();
  const [email, setEmail] = useState(user.email ?? '');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string>();
  const [isPasswordWrong, setIsPasswordWrong] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(hasConfirmed);
  const emailInput = useRef<HTMLInputElement>(null);
  const passwordInput = useRef<HTMLInputElement>(null);
  const hasPassword = user.signInMethods.includes('password');

  if (!hasPassword && !isConfirmed) {
    return (
      <SignInAgainDialog
        purpose="change_email"
        title={t('changeEmail.dialogTitle')}
        providerName={providerName}
        refusal={problem}
        onClose={onClose}
      />
    );
  }

  const refuseEmail = (error: string) => {
    setEmailError(error);
    emailInput.current?.focus();
  };
  const submit = () => {
    setEmailError(undefined);
    setIsPasswordWrong(false);
    const body = { email, ...(hasPassword && { currentPassword: password }) };
    const issue = changeEmailRoute.schema.body.safeParse(body).error?.issues[0];
    const broken = issue && fieldProblemOf(issue);
    if (broken) {
      refuseEmail(describeFieldProblem(t, broken));
      return;
    }
    void send(
      (request) => changeEmail(body, request),
      (updated) => {
        updateUser(updated);
        onDone(updated.email);
      },
      (code) => {
        if (code === 'email_taken') refuseEmail(t('changeEmail.emailTakenError'));
        else if (code === 'wrong_password') {
          setIsPasswordWrong(true);
          passwordInput.current?.focus();
        } else {
          if (code === 'sign_in_again') setIsConfirmed(false);
          return false;
        }
        return true;
      },
    );
  };

  return (
    <SettingsDialog
      title={t('changeEmail.dialogTitle')}
      intro={
        user.email === null
          ? t('changeEmail.introWithoutEmailText')
          : t('changeEmail.introText', { email: user.email })
      }
      submitLabel={isBusy ? t('changeEmail.submitButtonWhileBusy') : t('changeEmail.submitButton')}
      isReady={!hasPassword || password !== ''}
      isBusy={isBusy}
      problem={problem}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        ref={emailInput}
        label={t('changeEmail.emailLabel')}
        hint={user.email === null ? undefined : t('changeEmail.emailHint')}
        type="email"
        autoComplete="email"
        error={emailError}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
        }}
      />
      {hasPassword && (
        <CurrentPasswordField
          ref={passwordInput}
          label={t('currentPassword.confirmLabel')}
          hint={t('currentPassword.confirmHint')}
          isWrong={isPasswordWrong}
          value={password}
          onChange={setPassword}
        />
      )}
    </SettingsDialog>
  );
}
