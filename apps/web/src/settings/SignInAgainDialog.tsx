import type { ConfirmPurpose } from '@cleffolio/contracts';
import { confirmWithProvider } from '@cleffolio/api-client';
import { useTranslation } from 'react-i18next';
import type { Problem } from '../account/problems.tsx';
import { useChange } from './change.ts';
import { SettingsDialog } from './SettingsDialog.tsx';

/** Comes before a change by someone who has no password to confirm it with. */
export function SignInAgainDialog({
  purpose,
  title,
  providerName,
  refusal,
  onClose,
}: {
  purpose: ConfirmPurpose;
  title: string;
  providerName: string;
  /** Why they are here again. */
  refusal: Problem | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { isBusy, problem, send, leaveFor } = useChange();
  return (
    <SettingsDialog
      title={title}
      intro={t('signInAgain.introText', { providerName })}
      submitLabel={
        isBusy
          ? t('signInAgain.submitButtonWhileBusy')
          : t('signInAgain.submitButton', { providerName })
      }
      isBusy={isBusy}
      problem={problem ?? (isBusy ? undefined : refusal)}
      onSubmit={() =>
        void send(
          (request) => confirmWithProvider({ purpose }, request),
          ({ address }) => {
            leaveFor(address);
          },
        )
      }
      onClose={onClose}
    />
  );
}
