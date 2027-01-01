import {
  providerReturn,
  providerReturnParameter,
  type ProviderReturn,
  type SignInOptions,
} from '@cleffolio/contracts';
import { getSignInOptions } from '@cleffolio/api-client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession, withoutParameter } from '../account/session.ts';
import { ScrolledTo } from '../admin/user-problems.tsx';
import { ask } from '../api.ts';
import { Button } from '../components/Button.tsx';
import { ListRow } from '../components/ListRow.tsx';
import { Notice } from '../components/Notice.tsx';
import enGB from '../messages/en-GB.json';
import { formatDate } from '../messages/formats.ts';
import { Page } from '../shell/Page.tsx';
import { ChangeEmailDialog } from './ChangeEmailDialog.tsx';
import { ChangeNameDialog } from './ChangeNameDialog.tsx';
import { ChangePasswordDialog } from './ChangePasswordDialog.tsx';
import { LinkProviderDialog, UnlinkProviderDialog } from './ProviderDialogs.tsx';
import { ThemeControl } from './ThemeControl.tsx';

type OpenDialog = 'name' | 'email' | 'password' | 'link' | 'unlink';
type Done = keyof typeof enGB.settingsDoneNotices;
type Options =
  { step: 'loading' | 'failed' } | { step: 'ready'; provider: SignInOptions['provider'] };

/** Where to go on for someone who is back from the provider. */
function afterReturn(result: ProviderReturn | undefined): {
  dialog?: OpenDialog;
  done?: Done;
  problem?: Problem;
} {
  switch (result) {
    case undefined:
      return {};
    case 'linked':
      return { done: 'provider_linked' };
    case 'confirmed_change_email':
      return { dialog: 'email' };
    case 'confirmed_set_password':
      return { dialog: 'password' };
    default:
      return { problem: result };
  }
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { user, signOut } = useSession();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const [start] = useState(() =>
    afterReturn(
      providerReturn.safeParse(new URLSearchParams(search).get(providerReturnParameter)).data,
    ),
  );
  const [dialog, setDialog] = useState(start.dialog);
  const [done, setDone] = useState(start.done);
  const [problem, setProblem] = useState(start.problem);
  const [hasConfirmed, setHasConfirmed] = useState(start.dialog !== undefined);
  const [options, setOptions] = useState<Options>({ step: 'loading' });

  // Otherwise it would all happen again when the page is loaded again.
  useEffect(() => {
    const rest = withoutParameter(search, providerReturnParameter);
    if (rest !== search) void navigate({ pathname, search: rest, hash }, { replace: true });
  }, [navigate, pathname, search, hash]);

  const loadOptions = useCallback(
    () =>
      ask(getSignInOptions).then((response) => {
        setOptions(
          response.status === 200
            ? { step: 'ready', provider: response.data.provider }
            : { step: 'failed' },
        );
      }),
    [],
  );
  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const open = (next: OpenDialog) => {
    setDone(undefined);
    setProblem(undefined);
    setDialog(next);
  };
  const close = () => {
    setDialog(undefined);
    // Whoever opens the dialog later than that is asked to sign in again first.
    setHasConfirmed(false);
  };
  const finish = (what: Done) => {
    close();
    setDone(what);
  };

  const hasPassword = user.signInMethods.includes('password');
  const isLinked = user.signInMethods.includes('provider');
  const provider = options.step === 'ready' ? options.provider : null;
  const providerName = provider?.name ?? t('users.unnamedProviderName');
  const passwordDetail = !hasPassword
    ? t('settings.noPasswordDetail')
    : user.passwordChangedAt === null
      ? t('settings.passwordSetDetail')
      : t('settings.passwordChangedDetail', { date: formatDate(user.passwordChangedAt) });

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
                <Button
                  aria-label={t('settings.changeEmailButtonLabel')}
                  onClick={() => {
                    open('email');
                  }}
                >
                  {t('settings.changeButton')}
                </Button>
              }
            />
            <ListRow
              title={t('settings.passwordTitle')}
              detail={passwordDetail}
              action={
                <Button
                  aria-label={
                    hasPassword
                      ? t('settings.changePasswordButtonLabel')
                      : t('settings.setPasswordButtonLabel')
                  }
                  onClick={() => {
                    open('password');
                  }}
                >
                  {hasPassword ? t('settings.changeButton') : t('settings.setPasswordButton')}
                </Button>
              }
            />
            {options.step === 'failed' && !isLinked && (
              <ListRow
                title={t('users.unnamedProviderName')}
                detail={t('settings.providerLoadErrorDetail')}
                action={
                  <Button onClick={() => void loadOptions()}>{t('common.tryAgainButton')}</Button>
                }
              />
            )}
            {isLinked && options.step !== 'loading' && (
              <ListRow
                title={providerName}
                detail={
                  hasPassword
                    ? t('settings.providerLinkedDetail')
                    : t('settings.providerOnlyDetail')
                }
                action={
                  hasPassword && (
                    <Button
                      aria-label={t('settings.unlinkButtonLabel', { providerName })}
                      onClick={() => {
                        open('unlink');
                      }}
                    >
                      {t('settings.unlinkButton')}
                    </Button>
                  )
                }
              />
            )}
            {!isLinked && provider && (
              <ListRow
                title={providerName}
                detail={t('settings.providerNotLinkedDetail')}
                action={
                  <Button
                    aria-label={t('settings.linkButtonLabel', { providerName })}
                    onClick={() => {
                      open('link');
                    }}
                  >
                    {t('settings.linkButton')}
                  </Button>
                }
              />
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
          providerName={providerName}
          hasConfirmed={hasConfirmed}
          onDone={(email) => {
            finish(email === null ? 'email_removed' : 'email_changed');
          }}
          onClose={close}
        />
      )}
      {dialog === 'password' && (
        <ChangePasswordDialog
          providerName={providerName}
          hasConfirmed={hasConfirmed}
          onDone={() => {
            finish(hasPassword ? 'password_changed' : 'password_set');
          }}
          onClose={close}
        />
      )}
      {dialog === 'link' && <LinkProviderDialog providerName={providerName} onClose={close} />}
      {dialog === 'unlink' && (
        <UnlinkProviderDialog
          providerName={providerName}
          onDone={() => {
            finish('provider_unlinked');
          }}
          onClose={close}
        />
      )}
    </Page>
  );
}
