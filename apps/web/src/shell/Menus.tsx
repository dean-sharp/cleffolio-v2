import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { useSession } from '../account/session.ts';
import { Icon } from '../components/Icon.tsx';
import { Logo } from '../components/Logo.tsx';

function MenuLink({
  to,
  holds = [],
  children,
}: {
  to: string;
  /** Other pages that are reached through this one. */
  holds?: readonly string[];
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const isHere = pathname === to;
  const isInside =
    holds.includes(pathname) ||
    [to, ...holds].some((path) => path !== '/' && pathname.startsWith(`${path}/`));
  return (
    <Link to={to} aria-current={isHere ? 'page' : isInside ? 'true' : undefined}>
      {children}
    </Link>
  );
}

/** Both menus are always in the page, and shell.css shows the one that suits the screen. */
export function SideMenu() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { user } = useSession();
  return (
    <nav className="menu side-menu" aria-label={t('menu.screenReaderLabel')}>
      <div className="side-menu-logo">
        <Logo size="small" />
      </div>
      <MenuLink to="/">{t('sideMenu.myLibraryLink')}</MenuLink>
      <MenuLink to="/household">{t('sideMenu.householdLink')}</MenuLink>
      <MenuLink to="/practice">{t('sideMenu.practiceLink')}</MenuLink>
      <MenuLink to="/books">{t('sideMenu.booksLink')}</MenuLink>
      {/* Everything in More is in this menu, so it is only here if the tablet is turned while on it. */}
      {pathname === '/more' && <MenuLink to="/more">{t('sideMenu.moreLink')}</MenuLink>}
      <p className="side-menu-heading detail">{t('sideMenu.savedSearchesHeading')}</p>
      <p className="side-menu-empty detail">{t('sideMenu.noSavedSearchesText')}</p>
      <div className="side-menu-end">
        {user.role === 'admin' && <MenuLink to="/admin">{t('sideMenu.adminLink')}</MenuLink>}
        <MenuLink to="/settings">{t('sideMenu.settingsLink')}</MenuLink>
      </div>
    </nav>
  );
}

export function BottomMenu() {
  const { t } = useTranslation();
  return (
    <nav className="menu bottom-menu" aria-label={t('menu.screenReaderLabel')}>
      <MenuLink to="/">
        <Icon name="library" />
        {t('bottomMenu.libraryLink')}
      </MenuLink>
      <MenuLink to="/household">
        <Icon name="household" />
        {t('bottomMenu.householdLink')}
      </MenuLink>
      <MenuLink to="/practice">
        <Icon name="practice" />
        {t('bottomMenu.practiceLink')}
      </MenuLink>
      <MenuLink to="/more" holds={['/books', '/settings', '/admin']}>
        <Icon name="more" />
        {t('bottomMenu.moreLink')}
      </MenuLink>
    </nav>
  );
}
