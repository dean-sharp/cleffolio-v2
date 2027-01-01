import { useId } from 'react';

interface SegmentedControlProps<Value extends string> {
  label: string;
  /** For when the same words are beside it already. They are still read out. */
  hideLabel?: boolean;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  disabled?: boolean;
}

/** Radio buttons underneath, so the arrow keys move between the options. */
export function SegmentedControl<Value extends string>({
  label,
  hideLabel = false,
  options,
  value,
  onChange,
  disabled = false,
}: SegmentedControlProps<Value>) {
  const name = useId();
  return (
    <fieldset className="segments" disabled={disabled}>
      <legend className={hideLabel ? 'visually-hidden' : undefined}>{label}</legend>
      <div className="segments-options">
        {options.map((option) => (
          <label key={option.value} className="segment">
            <input
              type="radio"
              name={name}
              checked={option.value === value}
              onChange={() => {
                onChange(option.value);
              }}
            />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
