import type { AdminUser } from '@cleffolio/contracts';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button.tsx';

/** Everyone who has been let in. On a phone, admin.css lists the cells below each other. */
export function UserTable({
  users,
  providerName,
  onManage,
}: {
  users: AdminUser[];
  providerName: string;
  onManage: (user: AdminUser) => void;
}) {
  const { t } = useTranslation();
  const describeSignIn = ({ signInMethods }: AdminUser) => {
    if (!signInMethods.includes('provider')) return t('users.signsInWithPassword');
    return signInMethods.includes('password')
      ? t('users.signsInWithBoth', { providerName })
      : t('users.signsInWithProvider', { providerName });
  };
  return (
    <table className="user-table">
      <thead>
        <tr>
          <th scope="col">{t('users.nameColumn')}</th>
          <th scope="col">{t('users.roleColumn')}</th>
          <th scope="col">{t('users.signsInWithColumn')}</th>
          <th scope="col">
            <span className="visually-hidden">{t('users.manageColumn')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {users.map((user) => (
          <tr key={user.id}>
            <th scope="row" className="may-be-long">
              <span className="list-row-title">{user.displayName}</span>
              <span className="detail">{user.username}</span>
              {user.status === 'disabled' && (
                <span className="user-disabled">{t('users.disabledStatus')}</span>
              )}
            </th>
            <td>{user.role === 'admin' ? t('userRole.admin') : t('userRole.user')}</td>
            <td className="may-be-long">{describeSignIn(user)}</td>
            <td className="user-manage">
              <Button
                aria-label={t('users.manageButtonLabel', { displayName: user.displayName })}
                onClick={() => {
                  onManage(user);
                }}
              >
                {t('users.manageButton')}
              </Button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Above the others, because someone is waiting for an answer. */
export function PendingUsers({
  users,
  providerName,
  approving,
  onApprove,
  onDecline,
}: {
  users: AdminUser[];
  providerName: string;
  /** The IDs of the users who are being approved. */
  approving: string[];
  onApprove: (user: AdminUser) => void;
  onDecline: (user: AdminUser) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul className="pending-users" aria-label={t('users.pendingListLabel')}>
      {users.map((user) => {
        const { id, displayName, username, email, role, signInMethods } = user;
        return (
          <li key={id} className="pending-user">
            <div className="pending-user-text">
              <strong>{t('users.pendingTitle', { displayName })}</strong>
              {signInMethods.includes('provider') && (
                <p>
                  {email === null
                    ? t('users.pendingWithoutEmailText', { providerName })
                    : t('users.pendingText', { providerName, email })}
                </p>
              )}
              <p className="detail">
                {role === 'admin'
                  ? t('users.pendingAdminDetail', { username })
                  : t('users.pendingUserDetail', { username })}
              </p>
            </div>
            <div className="pending-user-actions">
              <Button
                disabled={approving.includes(id)}
                aria-label={t('users.declineButtonLabel', { displayName })}
                onClick={() => {
                  onDecline(user);
                }}
              >
                {t('users.declineButton')}
              </Button>
              <Button
                variant="primary"
                aria-label={t('users.approveButtonLabel', { displayName })}
                onClick={() => {
                  onApprove(user);
                }}
              >
                {approving.includes(id)
                  ? t('users.approveButtonWhileBusy')
                  : t('users.approveButton')}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
