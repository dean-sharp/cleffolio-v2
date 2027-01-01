import { changePassword } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isReady, NewPasswordFields, noPassword } from '../account/NewPasswordFields.tsx';
import { useSession } from '../account/session.ts';
import { useChange } from './change.ts';
import { CurrentPasswordField, SettingsDialog } from './SettingsDialog.tsx';
import { SignInAgainDialog } from './SignInAgainDialog.tsx';

/** Also sets a first password, for someone who only signs in through the provider. */
export function ChangePasswordDialog({
  providerName,
  hasConfirmed,
  onDone,
  onClose,
}: {
  providerName: string;
  /** Whether someone without a password has just signed in through the provider again. */
  hasConfirmed: boolean;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { user, updateUser } = useSession();
  const { isBusy, problem, send } = useChange();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState(noPassword);
  const [isCurrentWrong, setIsCurrentWrong] = useState(false);
  const [isUnchanged, setIsUnchanged] = useState(false);
  const [isConfirmed, setIsConfirmed] = useState(hasConfirmed);
  const currentInput = useRef<HTMLInputElement>(null);
  const newInput = useRef<HTMLInputElement>(null);
  const hasPassword = user.signInMethods.includes('password');
  const title = hasPassword ? t('changePassword.dialogTitle') : t('setPassword.dialogTitle');

  if (!hasPassword && !isConfirmed) {
    return (
      <SignInAgainDialog
        purpose="set_password"
        title={title}
        providerName={providerName}
        refusal={problem}
        onClose={onClose}
      />
    );
  }

  const submit = () => {
    setIsCurrentWrong(false);
    setIsUnchanged(false);
    const body = { newPassword: password.text, ...(hasPassword && { currentPassword }) };
    void send(
      (request) => changePassword(body, request),
      (updated) => {
        updateUser(updated);
        onDone();
      },
      (code) => {
        if (code === 'wrong_password') {
          setIsCurrentWrong(true);
          currentInput.current?.focus();
        } else if (code === 'password_unchanged') {
          setIsUnchanged(true);
          newInput.current?.focus();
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
      title={title}
      intro={
        hasPassword
          ? undefined
          : t('setPassword.introText', { username: user.username, providerName })
      }
      submitLabel={
        hasPassword
          ? isBusy
            ? t('changePassword.submitButtonWhileBusy')
            : t('changePassword.submitButton')
          : isBusy
            ? t('setPassword.submitButtonWhileBusy')
            : t('setPassword.submitButton')
      }
      isReady={isReady(password) && (!hasPassword || currentPassword !== '')}
      isBusy={isBusy}
      problem={problem}
      onSubmit={submit}
      onClose={onClose}
    >
      {hasPassword ? (
        <CurrentPasswordField
          ref={currentInput}
          label={t('changePassword.currentPasswordLabel')}
          isWrong={isCurrentWrong}
          value={currentPassword}
          onChange={setCurrentPassword}
        />
      ) : (
        <input type="text" autoComplete="username" value={user.username} readOnly hidden />
      )}
      <NewPasswordFields
        ref={newInput}
        label={t('changePassword.newPasswordLabel')}
        repeatLabel={t('changePassword.repeatNewPasswordLabel')}
        error={isUnchanged ? t('changePassword.newPasswordUnchangedError') : undefined}
        value={password}
        onChange={setPassword}
      />
    </SettingsDialog>
  );
}
