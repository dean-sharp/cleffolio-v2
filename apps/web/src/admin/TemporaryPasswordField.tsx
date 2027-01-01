import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { PasswordRequirements } from '../account/NewPasswordFields.tsx';
import { Field } from '../components/Field.tsx';

/** Shows what is typed, because the admin has to pass it on. */
export function TemporaryPasswordField({
  hint,
  value,
  onChange,
}: {
  hint: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const listId = useId();
  return (
    <>
      <Field
        label={t('temporaryPassword.label')}
        hint={hint}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        describedBy={listId}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      />
      <PasswordRequirements id={listId} text={value} />
    </>
  );
}
