import { getSignInOptions } from '@cleffolio/api-client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { ListRow } from '../components/ListRow.tsx';
import { Notice } from '../components/Notice.tsx';
import { ScrolledTo } from '../components/ScrolledTo.tsx';
import enGB from '../messages/en-GB.json';
import { formatDate } from '../messages/formats.ts';
import { Page } from '../shell/Page.tsx';
import { ChangeEmailDialog } from './ChangeEmailDialog.tsx';
import { ChangeNameDialog } from './ChangeNameDialog.tsx';
import { ChangePasswordDialog } from './ChangePasswordDialog.tsx';
import { ThemeControl } from './ThemeControl.tsx';

type OpenDialog = 'name' | 'email' | 'password';
type Done = keyof typeof enGB.settingsDoneNotices;

/** What the provider of someone who signs in through it is called. Undefined until it is known. */
function useProviderName(isNeeded: boolean): string | undefined {
  const { t } = useTranslation();
  const [name, setName] = useState<string>();
  useEffect(() => {
    if (!isNeeded) return;
    // The name is the only thing missing without an answer, or if the provider was taken away.
    void ask(getSignInOptions).then(({ status, data }) => {
      setName((status === 200 && data.provider?.name) || t('users.unnamedProviderName'));
    });
  }, [isNeeded, t]);
  return name;
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { user, signOut } = useSession();
  const [dialog, setDialog] = useState<OpenDialog>();
  const [done, setDone] = useState<Done>();
  const [problem, setProblem] = useState<Problem>();
  const hasPassword = user.signInMethods.includes('password');
  const providerName = useProviderName(!hasPassword);

  const open = (next: OpenDialog) => {
    setDone(undefined);
    setProblem(undefined);
    setDialog(next);
  };
  const close = () => {
    setDialog(undefined);
  };
  const finish = (what: Done) => {
    close();
    setDone(what);
  };

  return (
    <Page
      title={t('settings.pageTitle')}
      inMore
      action={
        <Button onClick={() => void signOut().then(setProblem)}>{t('common.signOutButton')}</Button>
      }
    >
      {(problem ?? done) && (
        <div key={problem ?? done} className="settings-notice">
          <ScrolledTo>
            {problem ? (
              <ProblemNotice problem={problem} />
            ) : (
              done && (
                <Notice
                  title={t(`settingsDoneNotices.${done}`)}
                  onDismiss={() => {
                    setDone(undefined);
                  }}
                />
              )
            )}
          </ScrolledTo>
        </div>
      )}
      <div className="settings">
        <section className="page-section settings-display">
          <h2>{t('settings.displayHeading')}</h2>
          <ThemeControl />
        </section>
        <section className="page-section">
          <h2>{t('settings.accountHeading')}</h2>
          <ul className="list">
            <ListRow
              title={t('settings.nameTitle')}
              detail={user.displayName}
              action={
                <Button
                  aria-label={t('settings.changeNameButtonLabel')}
                  onClick={() => {
                    open('name');
                  }}
                >
                  {t('settings.changeButton')}
                </Button>
              }
            />
            <ListRow
              title={t('settings.emailTitle')}
              detail={user.email ?? t('settings.noEmailDetail')}
              action={
                hasPassword && (
                  <Button
                    aria-label={t('settings.changeEmailButtonLabel')}
                    onClick={() => {
                      open('email');
                    }}
                  >
                    {t('settings.changeButton')}
                  </Button>
                )
              }
            />
            {hasPassword && (
              <ListRow
                title={t('settings.passwordTitle')}
                detail={
                  user.passwordChangedAt === null
                    ? t('settings.passwordSetDetail')
                    : t('settings.passwordChangedDetail', {
                        date: formatDate(user.passwordChangedAt),
                      })
                }
                action={
                  <Button
                    aria-label={t('settings.changePasswordButtonLabel')}
                    onClick={() => {
                      open('password');
                    }}
                  >
                    {t('settings.changeButton')}
                  </Button>
                }
              />
            )}
            {providerName !== undefined && (
              <ListRow title={providerName} detail={t('settings.providerDetail')} />
            )}
          </ul>
        </section>
      </div>
      {dialog === 'name' && (
        <ChangeNameDialog
          onDone={() => {
            finish('name_changed');
          }}
          onClose={close}
        />
      )}
      {dialog === 'email' && (
        <ChangeEmailDialog
          onDone={(email) => {
            finish(email === null ? 'email_removed' : 'email_changed');
          }}
          onClose={close}
        />
      )}
      {dialog === 'password' && (
        <ChangePasswordDialog
          onDone={() => {
            finish('password_changed');
          }}
          onClose={close}
        />
      )}
    </Page>
  );
}
