import { checkPassword, type AdminUser } from '@cleffolio/contracts';
import { resetUserPassword } from '@cleffolio/api-client';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { TemporaryPasswordField } from './TemporaryPasswordField.tsx';
import { useExplain, type UserProblem, UserProblemNotice } from './user-problems.tsx';

export function ResetPasswordDialog({
  user,
  providerName,
  onReset,
  onGone,
  onClose,
}: {
  user: AdminUser;
  providerName: string;
  onReset: () => void;
  /** The user turned out not to exist any more, which the page has to show. */
  onGone: () => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const explain = useExplain();
  const formId = useId();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<UserProblem>();
  const [isBusy, setIsBusy] = useState(false);
  const { displayName, username } = user;

  const submit = async () => {
    if (isBusy) return;
    setProblem(undefined);
    setIsBusy(true);
    const response = await ask((request) =>
      resetUserPassword(user.id, { temporaryPassword: password }, request),
    );
    if (response.status === 200) {
      onReset();
      return;
    }
    const found = await explain(response);
    if (found === 'user_gone') await onGone();
    else setProblem(found);
    setIsBusy(false);
  };

  return (
    <Dialog
      title={t('resetPassword.dialogTitle', { displayName })}
      onClose={onClose}
      isBusy={isBusy}
      actions={
        <>
          <Button disabled={isBusy} onClick={onClose}>
            {t('common.cancelButton')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={!Object.values(checkPassword(password)).every(Boolean)}
          >
            {isBusy ? t('resetPassword.submitButtonWhileBusy') : t('resetPassword.submitButton')}
          </Button>
        </>
      }
    >
      {problem && <UserProblemNotice problem={problem} />}
      {user.signInMethods.includes('provider') ? (
        <>
          <p>{t('resetPassword.replacesProviderText', { displayName, providerName })}</p>
          <p>{t('resetPassword.passOnUsernameText', { username })}</p>
        </>
      ) : (
        <p>{t('resetPassword.explanationText')}</p>
      )}
      <form
        id={formId}
        className="dialog-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TemporaryPasswordField
          hint={t('resetPassword.temporaryPasswordHint')}
          value={password}
          onChange={setPassword}
        />
      </form>
    </Dialog>
  );
}
