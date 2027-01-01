import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Icon } from '../components/Icon.tsx';

/** Names the main part of the page, so that moving focus there reads the title out. */
export const pageTitleId = 'page-title';

interface PageProps {
  title: string;
  /** Adds a way back to the More menu, on screens that have one. */
  inMore?: boolean;
  /** A button at the end of the title's line. */
  action?: ReactNode;
  children: ReactNode;
}

export function Page({ title, inMore = false, action, children }: PageProps) {
  const { t } = useTranslation();
  useEffect(() => {
    document.title = t('browserTab.title', { pageTitle: title });
  }, [t, title]);

  return (
    <>
      <header className="page-header">
        {inMore && (
          <Link
            to="/more"
            className="button button-icon page-back"
            aria-label={t('shell.backToMoreLinkLabel')}
          >
            <Icon name="back" />
          </Link>
        )}
        <h1 id={pageTitleId}>{title}</h1>
        {action && <div className="page-action">{action}</div>}
      </header>
      {children}
    </>
  );
}
