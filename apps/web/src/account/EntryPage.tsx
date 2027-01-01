import type { SignInOptions } from '@cleffolio/contracts';
import { getStartProviderSignInUrl } from '@cleffolio/api-client';
import { type ReactNode, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { Logo } from '../components/Logo.tsx';
import { LoadingState } from '../components/states.tsx';
import { Notice } from '../components/Notice.tsx';

/** The layout of every screen that comes before the app itself. */
export function EntryPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const main = useRef<HTMLElement>(null);
  const titleId = useId();

  useEffect(() => {
    document.title = t('browserTab.title', { pageTitle: title });
  }, [t, title]);

  // One of these screens can replace another, which would leave focus nowhere.
  useEffect(() => {
    main.current?.focus();
  }, []);

  return (
    <main ref={main} className="entry" tabIndex={-1} aria-labelledby={titleId}>
      <div className="entry-content">
        <Logo size="large" />
        <div className="entry-heading">
          <h1 id={titleId}>{title}</h1>
          <p>{intro}</p>
        </div>
        {children}
      </div>
    </main>
  );
}

/** While the server is asked who is signed in. Doesn't take focus, because it is soon replaced. */
export function LoadingPage() {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = t('browserTab.title', { pageTitle: t('loading.pageTitle') });
  }, [t]);

  return (
    <main className="entry">
      <h1 className="visually-hidden">{t('loading.pageTitle')}</h1>
      <LoadingState />
    </main>
  );
}

/**
 * Whether the browser would throw the session cookie away, so that signing in could only fail.
 * Browsers treat the computer itself as secure, even without HTTPS.
 */
export const isHttpsMissing = ({ requiresHttps }: SignInOptions) =>
  requiresHttps && !window.isSecureContext;

/** Takes the place of the form, so that nobody sends a password that others could read. */
export function HttpsNeeded() {
  const { t } = useTranslation();
  return (
    <Notice tone="attention" title={t('entry.httpsNeededTitle')}>
      <p>{t('entry.httpsNeededProblemText')}</p>
      <p>{t('entry.httpsNeededSolutionText')}</p>
    </Notice>
  );
}

/** Nothing at all unless the server has a provider. */
export function ProviderSignIn({
  provider,
  keepSignedIn,
}: {
  provider: SignInOptions['provider'];
  keepSignedIn: boolean;
}) {
  const { t } = useTranslation();
  const { pathname, search, hash } = useLocation();
  if (!provider) return null;
  return (
    <>
      <p className="entry-or">{t('entry.orDivider')}</p>
      {/* A link, because the browser itself has to go to the provider. */}
      <a
        className="button button-secondary"
        href={getStartProviderSignInUrl({
          keepSignedIn: keepSignedIn ? 'true' : 'false',
          returnTo: `${pathname}${search}${hash}`,
        })}
      >
        {t('entry.continueWithProviderButton', { providerName: provider.name })}
      </a>
    </>
  );
}
