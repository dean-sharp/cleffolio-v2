import { linkProvider, unlinkProvider } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../account/session.ts';
import { useChange } from './change.ts';
import { CurrentPasswordField, SettingsDialog } from './SettingsDialog.tsx';

/** What both dialogs ask for, and what they show when it is wrong. */
function usePasswordCheck() {
  const [password, setPassword] = useState('');
  const [isWrong, setIsWrong] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return {
    password,
    fieldProps: { ref: input, value: password, onChange: setPassword, isWrong },
    reset: () => {
      setIsWrong(false);
    },
    onRefused: (code: string | undefined) => {
      if (code !== 'wrong_password') return false;
      setIsWrong(true);
      input.current?.focus();
      return true;
    },
  };
}

export function LinkProviderDialog({
  providerName,
  onClose,
}: {
  providerName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { isBusy, problem, send, leaveFor } = useChange();
  const { password, fieldProps, reset, onRefused } = usePasswordCheck();
  return (
    <SettingsDialog
      title={t('linkProvider.dialogTitle', { providerName })}
      intro={t('linkProvider.introText', { providerName })}
      submitLabel={
        isBusy
          ? t('linkProvider.submitButtonWhileBusy')
          : t('linkProvider.submitButton', { providerName })
      }
      isReady={password !== ''}
      isBusy={isBusy}
      problem={problem}
      onSubmit={() => {
        reset();
        void send(
          (request) => linkProvider({ currentPassword: password }, request),
          ({ address }) => {
            leaveFor(address);
          },
          onRefused,
        );
      }}
      onClose={onClose}
    >
      <CurrentPasswordField
        {...fieldProps}
        label={t('currentPassword.confirmLabel')}
        hint={t('currentPassword.confirmHint')}
      />
    </SettingsDialog>
  );
}

export function UnlinkProviderDialog({
  providerName,
  onDone,
  onClose,
}: {
  providerName: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { user, updateUser } = useSession();
  const { isBusy, problem, send } = useChange();
  const { password, fieldProps, reset, onRefused } = usePasswordCheck();
  return (
    <SettingsDialog
      title={t('unlinkProvider.dialogTitle', { providerName })}
      intro={t('unlinkProvider.introText', { username: user.username, providerName })}
      submitLabel={
        isBusy ? t('unlinkProvider.submitButtonWhileBusy') : t('unlinkProvider.submitButton')
      }
      isReady={password !== ''}
      isBusy={isBusy}
      problem={problem}
      onSubmit={() => {
        reset();
        void send(
          (request) => unlinkProvider({ currentPassword: password }, request),
          (updated) => {
            updateUser(updated);
            onDone();
          },
          onRefused,
        );
      }}
      onClose={onClose}
    >
      <CurrentPasswordField
        {...fieldProps}
        label={t('currentPassword.confirmLabel')}
        hint={t('currentPassword.confirmHint')}
      />
    </SettingsDialog>
  );
}
