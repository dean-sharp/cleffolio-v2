import {
  checkPassword,
  createUser as createUserRoute,
  fieldProblemOf,
  type AdminUser,
} from '@cleffolio/contracts';
import { createUser } from '@cleffolio/api-client';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ask, codeOf } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Field } from '../components/Field.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { describeFieldProblem } from '../messages/field-problems.ts';
import { TemporaryPasswordField } from './TemporaryPasswordField.tsx';
import { useExplain, type UserProblem, UserProblemNotice } from './user-problems.tsx';

export function AddUserDialog({
  onAdded,
  onClose,
}: {
  onAdded: (user: AdminUser) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const explain = useExplain();
  const formId = useId();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<AdminUser['role']>('user');
  const [errors, setErrors] = useState<{
    username?: string | undefined;
    email?: string | undefined;
  }>({});
  const [problem, setProblem] = useState<UserProblem>();
  const [isBusy, setIsBusy] = useState(false);
  const usernameInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);

  const showErrors = (found: typeof errors) => {
    setErrors(found);
    (found.username ? usernameInput : emailInput).current?.focus();
  };

  const submit = async () => {
    if (isBusy) return;
    setProblem(undefined);
    setErrors({});
    const body = { username, email, temporaryPassword: password, role };
    const { error } = createUserRoute.schema.body.safeParse(body);
    const errorOf = (name: string) => {
      const issue = error?.issues.find(({ path }) => path[0] === name);
      const broken = issue && fieldProblemOf(issue);
      return broken && describeFieldProblem(t, broken);
    };
    const found = { username: errorOf('username'), email: errorOf('email') };
    if (found.username || found.email) {
      showErrors(found);
      return;
    }
    setIsBusy(true);
    const response = await ask((request) => createUser(body, request));
    if (response.status === 201) {
      onAdded(response.data);
      return;
    }
    switch (codeOf(response)) {
      case 'username_taken':
        showErrors({ username: t('addUser.usernameTakenError') });
        break;
      case 'email_taken':
        showErrors({ email: t('addUser.emailTakenError') });
        break;
      default:
        setProblem(await explain(response));
    }
    setIsBusy(false);
  };

  return (
    <Dialog
      title={t('addUser.dialogTitle')}
      onClose={onClose}
      isBusy={isBusy}
      actions={
        <>
          <Button disabled={isBusy} onClick={onClose}>
            {t('common.cancelButton')}
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="primary"
            disabled={!Object.values(checkPassword(password)).every(Boolean)}
          >
            {isBusy ? t('addUser.submitButtonWhileBusy') : t('addUser.submitButton')}
          </Button>
        </>
      }
    >
      {problem && <UserProblemNotice problem={problem} />}
      <form
        id={formId}
        className="dialog-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          ref={usernameInput}
          label={t('addUser.usernameLabel')}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          error={errors.username}
          value={username}
          onChange={(event) => {
            setUsername(event.target.value);
          }}
        />
        <Field
          ref={emailInput}
          label={t('addUser.emailLabel')}
          type="email"
          autoComplete="off"
          placeholder={t('addUser.emailPlaceholder')}
          error={errors.email}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <TemporaryPasswordField
          hint={t('addUser.temporaryPasswordHint')}
          value={password}
          onChange={setPassword}
        />
        <SegmentedControl
          label={t('userRole.label')}
          options={[
            { value: 'user', label: t('userRole.user') },
            { value: 'admin', label: t('userRole.admin') },
          ]}
          value={role}
          onChange={setRole}
        />
      </form>
    </Dialog>
  );
}
