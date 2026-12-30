import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from './Icon.tsx';

type ListRowProps = {
  title: string;
  detail?: string;
} & (
  | { /** Makes the whole row a link. */ to: string; action?: never }
  | { to?: never; /** A button or other control at the end of the row. */ action?: ReactNode }
);

/** Goes inside `<ul className="list">`. */
export function ListRow({ title, detail, to, action }: ListRowProps) {
  const text = (
    <span className="list-row-text">
      <span className="list-row-title">{title}</span>
      {detail && <span className="detail">{detail}</span>}
    </span>
  );
  return (
    <li className="list-row">
      {to === undefined ? (
        <div className="list-row-content">
          {text}
          {action}
        </div>
      ) : (
        <Link to={to} className="list-row-content">
          {text}
          <Icon name="forward" />
        </Link>
      )}
    </li>
  );
}
