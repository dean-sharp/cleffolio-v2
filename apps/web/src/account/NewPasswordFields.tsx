import {
  checkPassword,
  passwordLimits,
  passwordRequirements,
  type PasswordRequirement,
} from '@cleffolio/contracts';
import { type Ref, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from '../components/Field.tsx';
import { Icon } from '../components/Icon.tsx';

export interface NewPassword {
  text: string;
  repeated: string;
}

export const noPassword: NewPassword = { text: '', repeated: '' };

/** Whether it meets every requirement and was typed the same way twice. */
export const isReady = ({ text, repeated }: NewPassword) =>
  text === repeated && Object.values(checkPassword(text)).every(Boolean);

/** What a password still needs, and what it has already. */
export function PasswordRequirements({ id: listId, text }: { id: string; text: string }) {
  const { t } = useTranslation();
  const met = checkPassword(text);
  const wording: Record<PasswordRequirement, string> = {
    minLength: t('newPassword.requirementList.minLength', { count: passwordLimits.min }),
    maxLength: t('newPassword.requirementList.maxLength', { count: passwordLimits.max }),
    capitalLetter: t('newPassword.requirementList.capitalLetter'),
    smallLetter: t('newPassword.requirementList.smallLetter'),
    number: t('newPassword.requirementList.number'),
    symbol: t('newPassword.requirementList.symbol'),
  };
  return (
    <ul id={listId} className="requirements" aria-live="polite">
      {passwordRequirements
        // Nearly every password meets this one, so it only shows when it is broken.
        .filter(({ id }) => id !== 'maxLength' || !met.maxLength)
        .map(({ id }) => (
          <li key={id} className={met[id] ? 'is-met' : undefined} aria-atomic="true">
            <Icon name={met[id] ? 'done' : 'needed'} />
            <span>{wording[id]}</span>{' '}
            <span className="detail">
              {met[id]
                ? t('newPassword.requirementMetStatus')
                : t('newPassword.requirementNotMetStatus')}
            </span>
          </li>
        ))}
    </ul>
  );
}

/** A new password, typed twice, with what it still needs. */
export function NewPasswordFields({
  label,
  repeatLabel,
  value,
  onChange,
  error,
  ref,
}: {
  label: string;
  repeatLabel: string;
  value: NewPassword;
  onChange: (value: NewPassword) => void;
  error?: string | undefined;
  ref?: Ref<HTMLInputElement>;
}) {
  const { t } = useTranslation();
  const listId = useId();
  const [hasLeftRepeat, setHasLeftRepeat] = useState(false);
  const { text, repeated } = value;
  // Someone still typing the same thing hasn't made a mistake.
  const isDifferent =
    repeated !== '' && repeated !== text && (hasLeftRepeat || !text.startsWith(repeated));

  return (
    <>
      <Field
        ref={ref}
        label={label}
        type="password"
        autoComplete="new-password"
        describedBy={listId}
        error={error}
        value={text}
        onChange={(event) => {
          onChange({ text: event.target.value, repeated });
        }}
      />
      <PasswordRequirements id={listId} text={text} />
      <Field
        label={repeatLabel}
        type="password"
        autoComplete="new-password"
        error={isDifferent ? t('newPassword.repeatedDifferentlyError') : undefined}
        value={repeated}
        onChange={(event) => {
          onChange({ text, repeated: event.target.value });
        }}
        onFocus={() => {
          setHasLeftRepeat(false);
        }}
        onBlur={() => {
          setHasLeftRepeat(true);
        }}
      />
    </>
  );
}
