import type { AdminUser } from '@cleffolio/contracts';
import {
  approveUser,
  changeUserRole,
  declineUser,
  deleteUser,
  disableUser,
  enableUser,
  getSignInOptions,
  listUsers,
} from '@cleffolio/api-client';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../account/session.ts';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { Dialog } from '../components/Dialog.tsx';
import { Notice } from '../components/Notice.tsx';
import { ScrolledTo } from '../components/ScrolledTo.tsx';
import { ErrorState, LoadingState } from '../components/states.tsx';
import { NotFoundPage } from '../pages/placeholders.tsx';
import { Page } from '../shell/Page.tsx';
import { AddUserDialog } from './AddUserDialog.tsx';
import { ManageUserDialog, type UserAction } from './ManageUserDialog.tsx';
import { ResetPasswordDialog } from './ResetPasswordDialog.tsx';
import {
  describeUserProblem,
  useExplain,
  type UserProblem,
  UserProblemNotice,
} from './user-problems.tsx';
import { PendingUsers, UserTable } from './UserTable.tsx';

/** To anyone who isn't an admin, the same as an address that doesn't exist. */
export function AdminPage() {
  const { user } = useSession();
  return user.role === 'admin' ? <AdminUsersPage /> : <NotFoundPage />;
}

type List =
  | { step: 'loading' }
  | { step: 'failed'; problem: UserProblem }
  | { step: 'ready'; users: AdminUser[]; providerName: string | undefined };

type OpenDialog =
  | { name: 'add' }
  | { name: 'manage' | 'reset' | 'decline' | 'leave-role' | 'disable-self'; userId: string };

/** Everyone, however many pages that takes, or the answer that stopped it. */
async function findUsers() {
  const users: AdminUser[] = [];
  for (;;) {
    const response = await ask((request) =>
      listUsers({ limit: 100, offset: users.length }, request),
    );
    if (response.status !== 200) return response;
    const { items, total } = response.data;
    users.push(...items);
    if (items.length === 0 || users.length >= total) return users;
  }
}

async function findList(explain: ReturnType<typeof useExplain>): Promise<List | undefined> {
  const [users, options] = await Promise.all([findUsers(), ask(getSignInOptions)]);
  if (Array.isArray(users) && options.status === 200) {
    return { step: 'ready', users, providerName: options.data.provider?.name };
  }
  const problem = await explain(Array.isArray(users) ? options : users);
  return problem && { step: 'failed', problem };
}

function AdminUsersPage() {
  const { t } = useTranslation();
  const { user: self } = useSession();
  const explain = useExplain();
  const [list, setList] = useState<List>({ step: 'loading' });
  const [dialog, setDialog] = useState<OpenDialog>();
  /** What is under way, by the ID of its user. */
  const [busy, setBusy] = useState<Partial<Record<string, UserAction>>>({});
  const [refusals, setRefusals] = useState<{ user: AdminUser; problem: UserProblem }[]>([]);
  const [success, setSuccess] = useState<{ title: string; text?: string }>();
  /** Counts the times the list was asked for, so that a slow answer can't undo something newer. */
  const latest = useRef(0);

  const load = useCallback(async () => {
    latest.current += 1;
    const turn = latest.current;
    const next = await findList(explain);
    // Without a list, another screen has taken the place of this one.
    if (next && turn === latest.current) setList(next);
  }, [explain]);

  useEffect(() => {
    void load();
  }, [load]);

  // What was just pressed can be gone with its user, which would leave focus nowhere.
  useEffect(() => {
    if (
      (success !== undefined || refusals.length > 0) &&
      document.activeElement === document.body
    ) {
      document.getElementById('main')?.focus({ preventScroll: true });
    }
  }, [success, refusals]);

  const users = list.step === 'ready' ? list.users : [];
  const chosen =
    dialog && dialog.name !== 'add' ? users.find(({ id }) => id === dialog.userId) : undefined;

  /** What is behind a dialog stays until it has been seen. */
  const dismissRefusals = () => {
    if (dialog?.name === 'add') return;
    setRefusals((current) => (chosen ? current.filter(({ user }) => user.id !== chosen.id) : []));
  };
  /** Shows it in the user's own dialog, or else on the page. */
  const refuse = (user: AdminUser, problem: UserProblem) => {
    setRefusals((current) => [
      ...current.filter((refusal) => refusal.user.id !== user.id),
      { user, problem },
    ]);
  };
  const open = (next: OpenDialog | undefined) => {
    dismissRefusals();
    if (next) setSuccess(undefined);
    setDialog(next);
  };
  const close = () => {
    open(undefined);
  };

  /** Afterwards the list is asked for again, which also notices if the admin changed themselves. */
  const run = async (
    user: AdminUser,
    action: UserAction,
    send: (request: RequestInit) => Promise<{ status: number; data: unknown }>,
    onDone?: () => void,
  ) => {
    if (busy[user.id]) return;
    dismissRefusals();
    setSuccess(undefined);
    setBusy((current) => ({ ...current, [user.id]: action }));
    const response = await ask(send);
    if (response.status === 200 || response.status === 204) {
      await load();
      onDone?.();
    } else {
      const found = await explain(response);
      if (found === 'user_gone' || found === 'already_changed') await load();
      if (found) refuse(user, found);
    }
    setBusy((current) => ({ ...current, [user.id]: undefined }));
  };

  const changeRole = (user: AdminUser, role: AdminUser['role']) =>
    run(user, 'role', (request) => changeUserRole(user.id, { role }, request));
  const disable = (user: AdminUser) =>
    run(user, 'access', (request) => disableUser(user.id, request));

  const providerName =
    (list.step === 'ready' ? list.providerName : undefined) ?? t('users.unnamedProviderName');
  const pending = users.filter(({ status }) => status === 'pending');
  const problem = refusals.find(({ user }) => user.id === chosen?.id)?.problem;
  const problemNotice = problem && <UserProblemNotice problem={problem} />;

  const dialogFor = (user: AdminUser, name: OpenDialog['name']): ReactNode => {
    const { displayName } = user;
    const action = busy[user.id];
    const isBusy = action !== undefined;
    const manage = () => {
      open({ name: 'manage', userId: user.id });
    };
    switch (name) {
      case 'add':
        return null;
      case 'manage': {
        const isSelf = user.id === self.id;
        return (
          <ManageUserDialog
            user={user}
            isSelf={isSelf}
            busy={action}
            problem={problem}
            onChangeRole={(role) => {
              if (isSelf) open({ name: 'leave-role', userId: user.id });
              else void changeRole(user, role);
            }}
            onResetPassword={() => {
              open({ name: 'reset', userId: user.id });
            }}
            onChangeAccess={() => {
              if (user.status === 'disabled') {
                void run(user, 'access', (request) => enableUser(user.id, request));
              } else if (isSelf) open({ name: 'disable-self', userId: user.id });
              else void disable(user);
            }}
            onDelete={() =>
              void run(
                user,
                'delete',
                (request) => deleteUser(user.id, request),
                () => {
                  close();
                  setSuccess({ title: t('users.deletedTitle', { displayName }) });
                },
              )
            }
            onClose={close}
          />
        );
      }
      case 'reset':
        return (
          <ResetPasswordDialog
            user={user}
            onReset={() => {
              close();
              setSuccess({
                title: t('users.passwordResetTitle', { displayName }),
                text: t('users.passwordResetText', { username: user.username }),
              });
              void load();
            }}
            onGone={async () => {
              await load();
              refuse(user, 'user_gone');
            }}
            onClose={manage}
          />
        );
      case 'decline':
        return (
          <Dialog
            title={t('declineUser.dialogTitle', { displayName })}
            onClose={close}
            isBusy={isBusy}
            actions={
              <>
                <Button disabled={isBusy} onClick={close}>
                  {t('common.cancelButton')}
                </Button>
                <Button
                  variant="delete"
                  onClick={() =>
                    void run(
                      user,
                      'decline',
                      (request) => declineUser(user.id, request),
                      () => {
                        close();
                        setSuccess({ title: t('users.declinedTitle', { displayName }) });
                      },
                    )
                  }
                >
                  {action === 'decline'
                    ? t('declineUser.confirmButtonWhileBusy')
                    : t('declineUser.confirmButton')}
                </Button>
              </>
            }
          >
            {problemNotice}
            <p>{t('declineUser.explanationText')}</p>
          </Dialog>
        );
      case 'leave-role':
        return (
          <Dialog
            title={t('stopBeingAdmin.dialogTitle')}
            onClose={manage}
            isBusy={isBusy}
            actions={
              <>
                <Button disabled={isBusy} onClick={manage}>
                  {t('common.cancelButton')}
                </Button>
                <Button variant="primary" onClick={() => void changeRole(user, 'user')}>
                  {action === 'role'
                    ? t('stopBeingAdmin.confirmButtonWhileBusy')
                    : t('stopBeingAdmin.confirmButton')}
                </Button>
              </>
            }
          >
            {problemNotice}
            <p>{t('stopBeingAdmin.explanationText')}</p>
          </Dialog>
        );
      case 'disable-self':
        return (
          <Dialog
            title={t('disableSelf.dialogTitle')}
            onClose={manage}
            isBusy={isBusy}
            actions={
              <>
                <Button disabled={isBusy} onClick={manage}>
                  {t('common.cancelButton')}
                </Button>
                <Button variant="primary" onClick={() => void disable(user)}>
                  {action === 'access'
                    ? t('disableSelf.confirmButtonWhileBusy')
                    : t('disableSelf.confirmButton')}
                </Button>
              </>
            }
          >
            {problemNotice}
            <p>{t('disableSelf.explanationText')}</p>
          </Dialog>
        );
    }
  };

  return (
    <Page
      title={t('admin.pageTitle')}
      inMore
      action={
        <Button
          variant="primary"
          onClick={() => {
            open({ name: 'add' });
          }}
        >
          {t('users.addButton')}
        </Button>
      }
    >
      <section className="page-section users">
        <h2>{t('users.heading')}</h2>
        {success && (
          <ScrolledTo>
            <Notice
              title={success.title}
              onDismiss={() => {
                setSuccess(undefined);
              }}
            >
              {success.text}
            </Notice>
          </ScrolledTo>
        )}
        {refusals
          .filter(({ user }) => user.id !== chosen?.id)
          .map(({ user, problem }) => (
            <UserProblemNotice key={user.id} problem={problem} displayName={user.displayName} />
          ))}
        {list.step === 'loading' && <LoadingState />}
        {list.step === 'failed' && (
          <ErrorState
            title={t('users.loadErrorTitle')}
            onRetry={() => {
              setList({ step: 'loading' });
              void load();
            }}
          >
            {describeUserProblem(t, list.problem).text}
          </ErrorState>
        )}
        {list.step === 'ready' && (
          <>
            {pending.length > 0 && (
              <PendingUsers
                users={pending}
                providerName={providerName}
                approving={pending.map(({ id }) => id).filter((id) => busy[id] === 'approve')}
                onApprove={(user) =>
                  void run(
                    user,
                    'approve',
                    (request) => approveUser(user.id, request),
                    () => {
                      const { displayName } = user;
                      setSuccess({ title: t('users.approvedTitle', { displayName }) });
                    },
                  )
                }
                onDecline={({ id }) => {
                  open({ name: 'decline', userId: id });
                }}
              />
            )}
            <UserTable
              users={users.filter(({ status }) => status !== 'pending')}
              providerName={providerName}
              onManage={({ id }) => {
                open({ name: 'manage', userId: id });
              }}
            />
          </>
        )}
      </section>
      {dialog?.name === 'add' && (
        <AddUserDialog
          onAdded={({ displayName, username }) => {
            close();
            setSuccess({
              title: t('users.addedTitle', { displayName }),
              text: t('users.addedText', { username }),
            });
            void load();
          }}
          onClose={close}
        />
      )}
      {/* Keyed, so that each is a new dialog, which takes focus. */}
      {dialog && chosen && <div key={dialog.name}>{dialogFor(chosen, dialog.name)}</div>}
    </Page>
  );
}
