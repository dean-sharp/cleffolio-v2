import { type ComponentPropsWithRef, useId } from 'react';

type CheckboxProps = Omit<
  ComponentPropsWithRef<'input'>,
  'type' | 'id' | 'className' | 'aria-labelledby' | 'aria-describedby'
> & {
  label: string;
  detail?: string;
};

export function Checkbox({ label, detail, ...props }: CheckboxProps) {
  const id = useId();
  return (
    <label className="checkbox">
      <span className="checkbox-text">
        <span id={`${id}-label`}>{label}</span>
        {detail && (
          <span id={`${id}-detail`} className="detail">
            {detail}
          </span>
        )}
      </span>
      <input
        {...props}
        type="checkbox"
        aria-labelledby={`${id}-label`}
        aria-describedby={detail && `${id}-detail`}
      />
    </label>
  );
}
