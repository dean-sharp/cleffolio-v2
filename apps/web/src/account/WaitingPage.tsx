import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button.tsx';
import { Notice } from '../components/Notice.tsx';
import { EntryPage } from './EntryPage.tsx';
import { type Problem, ProblemNotice } from './problems.tsx';
import { RefusedSignInNotice } from './RefusedSignInNotice.tsx';
import { useSession } from './session.ts';

/** For someone whose account an admin hasn't approved yet. */
export function WaitingPage() {
  const { t } = useTranslation();
  const { user, refresh, signOut } = useSession();
  const [outcome, setOutcome] = useState<Problem | 'still_waiting'>();
  const [isBusy, setIsBusy] = useState(false);

  const check = async () => {
    if (isBusy) return;
    setOutcome(undefined);
    setIsBusy(true);
    // Once approved, this screen makes way for the app by itself.
    const session = await refresh();
    setOutcome(session.step === 'failed' ? session.problem : 'still_waiting');
    setIsBusy(false);
  };

  return (
    <EntryPage
      title={t('waiting.pageTitle')}
      intro={t('waiting.introText', { emailOrUsername: user.email ?? user.username })}
    >
      <RefusedSignInNotice />
      <p>{t('waiting.explanationText')}</p>
      {outcome === 'still_waiting' ? (
        <Notice title={t('waiting.stillWaitingTitle')}>{t('waiting.stillWaitingText')}</Notice>
      ) : (
        outcome && <ProblemNotice problem={outcome} />
      )}
      <Button variant="primary" onClick={() => void check()}>
        {isBusy ? t('waiting.checkAgainButtonWhileBusy') : t('waiting.checkAgainButton')}
      </Button>
      <Button
        onClick={() => {
          void signOut().then(setOutcome);
        }}
      >
        {t('waiting.useDifferentAccountButton')}
      </Button>
    </EntryPage>
  );
}
