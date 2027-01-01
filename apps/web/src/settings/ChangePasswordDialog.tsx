import { changePassword } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { isReady, NewPasswordFields, noPassword } from '../account/NewPasswordFields.tsx';
import { useSession } from '../account/session.ts';
import { useChange } from './change.ts';
import { CurrentPasswordField, SettingsDialog } from './SettingsDialog.tsx';

export function ChangePasswordDialog({
  onDone,
  onClose,
}: {
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { updateUser } = useSession();
  const { isBusy, problem, send } = useChange();
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState(noPassword);
  const [isCurrentWrong, setIsCurrentWrong] = useState(false);
  const [isUnchanged, setIsUnchanged] = useState(false);
  const currentInput = useRef<HTMLInputElement>(null);
  const newInput = useRef<HTMLInputElement>(null);

  const submit = () => {
    setIsCurrentWrong(false);
    setIsUnchanged(false);
    const body = { currentPassword, newPassword: password.text };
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
        } else return false;
        return true;
      },
    );
  };

  return (
    <SettingsDialog
      title={t('changePassword.dialogTitle')}
      submitLabel={
        isBusy ? t('changePassword.submitButtonWhileBusy') : t('changePassword.submitButton')
      }
      isReady={isReady(password) && currentPassword !== ''}
      isBusy={isBusy}
      problem={problem}
      onSubmit={submit}
      onClose={onClose}
    >
      <CurrentPasswordField
        ref={currentInput}
        label={t('changePassword.currentPasswordLabel')}
        isWrong={isCurrentWrong}
        value={currentPassword}
        onChange={setCurrentPassword}
      />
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
