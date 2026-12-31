import { type ReactNode, useEffect } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/Icon.tsx';

interface PageProps {
  title: string;
  /** Adds a way back to the More menu, on screens that have one. */
  inMore?: boolean;
  /** A button at the end of the title's line. */
  action?: ReactNode;
  children: ReactNode;
}

export function Page({ title, inMore = false, action, children }: PageProps) {
  useEffect(() => {
    document.title = `${title} · Cleffolio`;
  }, [title]);

  return (
    <>
      <header className="page-header">
        {inMore && (
          <Link to="/more" className="button button-icon page-back" aria-label="Back to More">
            <Icon name="back" />
          </Link>
        )}
        <h1>{title}</h1>
        {action && <div className="page-action">{action}</div>}
      </header>
      {children}
    </>
  );
}
