import type { SignInOptions } from '@cleffolio/contracts';
import { getStartProviderSignInUrl } from '@cleffolio/api-client';
import { type ReactNode, useEffect, useId, useRef } from 'react';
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
  const main = useRef<HTMLElement>(null);
  const titleId = useId();

  useEffect(() => {
    document.title = `${title} · Cleffolio`;
  }, [title]);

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
  useEffect(() => {
    document.title = 'Loading · Cleffolio';
  }, []);

  return (
    <main className="entry">
      <h1 className="visually-hidden">Loading</h1>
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
  return (
    <Notice tone="attention" title="A secure connection is needed">
      <p>
        This address starts with http://, so others on the network could read your password. Open
        Cleffolio at its https:// address instead.
      </p>
      <p>
        If it doesn’t have one, whoever looks after Cleffolio can set up HTTPS or, on a network they
        trust, turn on ALLOW_HTTP.
      </p>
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
  const { pathname, search, hash } = useLocation();
  if (!provider) return null;
  return (
    <>
      <p className="entry-or">or</p>
      {/* A link, because the browser itself has to go to the provider. */}
      <a
        className="button button-secondary"
        href={getStartProviderSignInUrl({
          keepSignedIn: keepSignedIn ? 'true' : 'false',
          returnTo: `${pathname}${search}${hash}`,
        })}
      >
        Continue with {provider.name}
      </a>
    </>
  );
}
