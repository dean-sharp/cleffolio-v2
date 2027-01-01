import { field, fieldProblemOf } from '@cleffolio/contracts';
import { updateCurrentUser } from '@cleffolio/api-client';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../account/session.ts';
import { Field } from '../components/Field.tsx';
import { describeFieldProblem } from '../messages/field-problems.ts';
import { useChange } from './change.ts';
import { SettingsDialog } from './SettingsDialog.tsx';

export function ChangeNameDialog({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { user, updateUser } = useSession();
  const { isBusy, problem, send } = useChange();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);

  const submit = () => {
    const issue = field.displayName.safeParse(displayName).error?.issues[0];
    const broken = issue && fieldProblemOf(issue);
    setError(broken && describeFieldProblem(t, broken));
    if (broken) {
      input.current?.focus();
      return;
    }
    void send(
      (request) => updateCurrentUser({ displayName }, request),
      (updated) => {
        updateUser(updated);
        onDone();
      },
    );
  };

  return (
    <SettingsDialog
      title={t('changeName.dialogTitle')}
      submitLabel={isBusy ? t('changeName.submitButtonWhileBusy') : t('changeName.submitButton')}
      isBusy={isBusy}
      problem={problem}
      onSubmit={submit}
      onClose={onClose}
    >
      <Field
        ref={input}
        label={t('changeName.nameLabel')}
        hint={t('changeName.nameHint')}
        autoComplete="name"
        error={error}
        value={displayName}
        onChange={(event) => {
          setDisplayName(event.target.value);
        }}
      />
    </SettingsDialog>
  );
}
