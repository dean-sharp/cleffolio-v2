import type { AdminUser } from '@cleffolio/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Field } from '../components/Field.tsx';
import { ListRow } from '../components/ListRow.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { type UserProblem, UserProblemNotice } from './user-problems.tsx';

/** What can be under way for a user, without a form of its own. */
export type UserAction = 'approve' | 'decline' | 'role' | 'access' | 'delete';

export function ManageUserDialog({
  user,
  isSelf,
  busy,
  problem,
  onChangeRole,
  onResetPassword,
  onChangeAccess,
  onDelete,
  onClose,
}: {
  user: AdminUser;
  /** Whether it is the admin's own account, which only another admin can reset or delete. */
  isSelf: boolean;
  busy: UserAction | undefined;
  problem: UserProblem | undefined;
  onChangeRole: (role: AdminUser['role']) => void;
  onResetPassword: () => void;
  onChangeAccess: () => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const formId = useId();
  const [typed, setTyped] = useState('');
  const { displayName, username } = user;
  /** Not what was pressed itself, which has focus and says what is happening. */
  const isHeldUp = (action?: UserAction) => busy !== undefined && busy !== action;
  const isDisabled = user.status === 'disabled';
  // Usernames are the same in upper and lower case, as when signing in.
  const isConfirmed = typed.trim().toLowerCase() === username;

  return (
    <Dialog
      title={displayName}
      onClose={onClose}
      isBusy={busy !== undefined}
      actions={
        <>
          <Button disabled={busy !== undefined} onClick={onClose}>
            {t('common.closeButton')}
          </Button>
          {!isSelf && (
            <Button
              type="submit"
              form={formId}
              variant="delete"
              disabled={!isConfirmed || isHeldUp('delete')}
            >
              {busy === 'delete'
                ? t('manageUser.deleteButtonWhileBusy')
                : t('manageUser.deleteButton')}
            </Button>
          )}
        </>
      }
    >
      {problem && <UserProblemNotice problem={problem} />}
      <p className="detail">{t('manageUser.usernameText', { username })}</p>
      <ul className="list">
        <ListRow
          title={t('userRole.label')}
          detail={
            busy === 'role' ? t('manageUser.roleDetailWhileBusy') : t('manageUser.roleDetail')
          }
          action={
            <SegmentedControl
              label={t('userRole.label')}
              hideLabel
              disabled={isHeldUp('role')}
              options={[
                { value: 'user', label: t('userRole.user') },
                { value: 'admin', label: t('userRole.admin') },
              ]}
              value={user.role}
              onChange={onChangeRole}
            />
          }
        />
        <ListRow
          title={t('manageUser.passwordTitle')}
          detail={isSelf ? t('manageUser.ownPasswordDetail') : t('manageUser.passwordDetail')}
          action={
            !isSelf && (
              <Button
                disabled={isHeldUp()}
                aria-label={t('manageUser.resetButtonLabel')}
                onClick={onResetPassword}
              >
                {t('manageUser.resetButton')}
              </Button>
            )
          }
        />
        <ListRow
          title={t('manageUser.accessTitle')}
          detail={isDisabled ? t('manageUser.disabledDetail') : t('manageUser.activeDetail')}
          action={
            <Button disabled={isHeldUp('access')} onClick={onChangeAccess}>
              {isDisabled
                ? busy === 'access'
                  ? t('manageUser.enableButtonWhileBusy')
                  : t('manageUser.enableButton')
                : busy === 'access'
                  ? t('manageUser.disableButtonWhileBusy')
                  : t('manageUser.disableButton')}
            </Button>
          }
        />
      </ul>
      {isSelf ? (
        <p className="detail">{t('manageUser.ownDeletionText')}</p>
      ) : (
        <form
          id={formId}
          className="dialog-form dialog-part"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (isConfirmed) onDelete();
          }}
        >
          <h3>{t('manageUser.deleteHeading', { displayName })}</h3>
          <p>{t('manageUser.deleteText')}</p>
          <Field
            label={t('manageUser.confirmUsernameLabel', { username })}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
            }}
          />
        </form>
      )}
    </Dialog>
  );
}
