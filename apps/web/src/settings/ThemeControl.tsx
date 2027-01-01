import type { CurrentUser } from '@cleffolio/contracts';
import { updateCurrentUser } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Problem, ProblemNotice, problemOf } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { ask, codeOf } from '../api.ts';
import { SegmentedControl } from '../components/SegmentedControl.tsx';

type Theme = CurrentUser['theme'];

/** Saved as soon as it is chosen. */
export function ThemeControl() {
  const { t } = useTranslation();
  const { user, updateUser, refresh } = useSession();
  const [chosen, setChosen] = useState<Theme>();
  const [problem, setProblem] = useState<Problem>();
  const latest = useRef<Theme>(user.theme);
  const isSending = useRef(false);

  const choose = async (theme: Theme) => {
    latest.current = theme;
    setChosen(theme);
    setProblem(undefined);
    // The arrow keys pass through every option. One request at a time, so that the last one wins.
    if (isSending.current) return;
    isSending.current = true;
    let sent: Theme | undefined;
    while (latest.current !== sent) {
      const next: Theme = latest.current;
      sent = next;
      const response = await ask((request) => updateCurrentUser({ theme: next }, request));
      if (response.status === 200) {
        updateUser(response.data);
      } else {
        latest.current = sent;
        if (codeOf(response) === 'unauthenticated') await refresh();
        else setProblem(problemOf(response));
      }
    }
    isSending.current = false;
    setChosen(undefined);
  };

  return (
    <>
      <SegmentedControl
        label={t('settings.themeLabel')}
        options={[
          { value: 'device', label: t('settings.themeDevice') },
          { value: 'light', label: t('settings.themeLight') },
          { value: 'dark', label: t('settings.themeDark') },
        ]}
        value={chosen ?? user.theme}
        onChange={(theme) => void choose(theme)}
      />
      {problem && <ProblemNotice problem={problem} />}
    </>
  );
}
