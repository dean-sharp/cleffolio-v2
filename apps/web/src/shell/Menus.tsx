import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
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
  const { pathname } = useLocation();
  return (
    <nav className="menu side-menu" aria-label="Main">
      <div className="side-menu-logo">
        <Logo size="small" />
      </div>
      <MenuLink to="/">My library</MenuLink>
      <MenuLink to="/household">Household</MenuLink>
      <MenuLink to="/practice">Practice</MenuLink>
      <MenuLink to="/books">Books</MenuLink>
      {/* Everything in More is in this menu, so it is only here if the tablet is turned while on it. */}
      {pathname === '/more' && <MenuLink to="/more">More</MenuLink>}
      <p className="side-menu-heading detail">Saved searches</p>
      <p className="side-menu-empty detail">None yet</p>
      <div className="side-menu-end">
        <MenuLink to="/admin">Admin</MenuLink>
        <MenuLink to="/settings">Settings</MenuLink>
      </div>
    </nav>
  );
}

export function BottomMenu() {
  return (
    <nav className="menu bottom-menu" aria-label="Main">
      <MenuLink to="/">
        <Icon name="library" />
        Library
      </MenuLink>
      <MenuLink to="/household">
        <Icon name="household" />
        Household
      </MenuLink>
      <MenuLink to="/practice">
        <Icon name="practice" />
        Practice
      </MenuLink>
      <MenuLink to="/more" holds={['/books', '/settings', '/admin']}>
        <Icon name="more" />
        More
      </MenuLink>
    </nav>
  );
}
