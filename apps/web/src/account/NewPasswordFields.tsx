import { checkPassword, passwordRequirements } from '@cleffolio/contracts';
import { type Ref, useId, useState } from 'react';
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
  const listId = useId();
  const [hasLeftRepeat, setHasLeftRepeat] = useState(false);
  const { text, repeated } = value;
  const met = checkPassword(text);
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
      <ul id={listId} className="requirements" aria-live="polite">
        {passwordRequirements
          // Nearly every password meets this one, so it only shows when it is broken.
          .filter(({ id }) => id !== 'maxLength' || !met.maxLength)
          .map(({ id, label: requirement }) => (
            <li key={id} className={met[id] ? 'is-met' : undefined} aria-atomic="true">
              <Icon name={met[id] ? 'done' : 'needed'} />
              <span>{requirement}</span>{' '}
              <span className="detail">{met[id] ? 'Done' : 'Needed'}</span>
            </li>
          ))}
      </ul>
      <Field
        label={repeatLabel}
        type="password"
        autoComplete="new-password"
        error={isDifferent ? 'The two passwords are different' : undefined}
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
