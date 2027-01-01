import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { Button } from '../components/Button.tsx';
import { ListRow } from '../components/ListRow.tsx';
import { Page } from '../shell/Page.tsx';

export function MorePage() {
  const { t } = useTranslation();
  const { user, signOut } = useSession();
  const [problem, setProblem] = useState<Problem>();
  return (
    <Page title={t('more.pageTitle')}>
      <section className="page-section">
        <h2>{t('more.savedSearchesHeading')}</h2>
        <ul className="list">
          <ListRow title={t('more.noSavedSearchesTitle')} detail={t('more.noSavedSearchesText')} />
        </ul>
        <ul className="list">
          <ListRow title={t('more.booksLink')} detail={t('more.booksLinkDetail')} to="/books" />
        </ul>
      </section>
      <section className="page-section">
        <h2>{user.displayName}</h2>
        <ul className="list">
          <ListRow
            title={t('more.settingsLink')}
            detail={t('more.settingsLinkDetail')}
            to="/settings"
          />
          {user.role === 'admin' && (
            <ListRow title={t('more.adminLink')} detail={t('more.adminLinkDetail')} to="/admin" />
          )}
        </ul>
      </section>
      <section className="page-section more-end">
        <Button onClick={() => void signOut().then(setProblem)}>{t('common.signOutButton')}</Button>
        {problem && <ProblemNotice problem={problem} />}
      </section>
    </Page>
  );
}
