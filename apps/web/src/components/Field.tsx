import { type ComponentPropsWithRef, type ReactNode, useId } from 'react';
import { Icon } from './Icon.tsx';

interface LabelProps {
  label: string;
  hint?: string | undefined;
  /** What is wrong and how to put it right. */
  error?: string | undefined;
  /** The id of something elsewhere that also describes the input. */
  describedBy?: string | undefined;
}

/** What ties an input to its label, hint and error. */
interface ControlProps {
  id: string;
  className: string;
  'aria-describedby': string | undefined;
  'aria-invalid': boolean;
}

type OwnProps = 'id' | 'className' | 'aria-describedby' | 'aria-invalid';

function Labelled({
  label,
  hint,
  error,
  describedBy,
  children,
}: LabelProps & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({
        id,
        className: 'field-control',
        'aria-describedby': [hintId, describedBy, errorId].filter(Boolean).join(' ') || undefined,
        'aria-invalid': Boolean(error),
      })}
      {hint && (
        <p id={hintId} className="detail">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error">
          <Icon name="attention" />
          {error}
        </p>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  error,
  describedBy,
  ...props
}: LabelProps & Omit<ComponentPropsWithRef<'input'>, OwnProps>) {
  return (
    <Labelled label={label} hint={hint} error={error} describedBy={describedBy}>
      {(control) => <input {...props} {...control} />}
    </Labelled>
  );
}

/** Its children are `<option>` elements. */
export function Select({
  label,
  hint,
  error,
  describedBy,
  ...props
}: LabelProps & Omit<ComponentPropsWithRef<'select'>, OwnProps>) {
  return (
    <Labelled label={label} hint={hint} error={error} describedBy={describedBy}>
      {(control) => <select {...props} {...control} />}
    </Labelled>
  );
}
