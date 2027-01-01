import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, ScrollRestoration, useLocation } from 'react-router';
import { RefusedSignInNotice } from '../account/RefusedSignInNotice.tsx';
import { pageTitleId } from './Page.tsx';
import { BottomMenu, SideMenu } from './Menus.tsx';

export function Shell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  const shownPath = useRef(pathname);

  // A new page doesn't move focus by itself, so a keyboard or screen reader would stay in the menu.
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    main.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="shell">
      <a className="button skip-link" href="#main">
        {t('shell.skipToContentLink')}
      </a>
      <SideMenu />
      <main ref={main} id="main" className="shell-main" tabIndex={-1} aria-labelledby={pageTitleId}>
        <RefusedSignInNotice />
        <Outlet />
      </main>
      <BottomMenu />
      <ScrollRestoration />
    </div>
  );
}
