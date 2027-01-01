import { type ReactNode, type Ref, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Field } from '../components/Field.tsx';

/** A dialog with a form that changes one thing about the account. */
export function SettingsDialog({
  title,
  intro,
  submitLabel,
  isReady = true,
  isBusy,
  problem,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  intro?: string | undefined;
  submitLabel: string;
  isReady?: boolean;
  isBusy: boolean;
  problem: Problem | undefined;
  onSubmit: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const formId = useId();
  return (
    <Dialog
      title={title}
      onClose={onClose}
      isBusy={isBusy}
      actions={
        <>
          <Button disabled={isBusy} onClick={onClose}>
            {t('common.cancelButton')}
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={!isReady}>
            {submitLabel}
          </Button>
        </>
      }
    >
      {problem && <ProblemNotice problem={problem} />}
      {intro && <p className="dialog-intro">{intro}</p>}
      <form
        id={formId}
        className="dialog-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        {children}
      </form>
    </Dialog>
  );
}

export function CurrentPasswordField({
  label,
  hint,
  isWrong,
  value,
  onChange,
  ref,
}: {
  label: string;
  hint?: string;
  isWrong: boolean;
  value: string;
  onChange: (value: string) => void;
  ref: Ref<HTMLInputElement>;
}) {
  const { t } = useTranslation();
  const { user } = useSession();
  return (
    <>
      {/* Tells password managers whose password it is. */}
      <input type="text" autoComplete="username" value={user.username} readOnly hidden />
      <Field
        ref={ref}
        label={label}
        hint={hint}
        type="password"
        autoComplete="current-password"
        error={isWrong ? t('currentPassword.wrongError') : undefined}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
    </>
  );
}
