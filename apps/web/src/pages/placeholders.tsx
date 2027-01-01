import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { Button } from '../components/Button.tsx';
import { EmptyState, ErrorState } from '../components/states.tsx';
import { Page } from '../shell/Page.tsx';

// Each of these is replaced by the issue that builds the real page.

export function LibraryPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('library.pageTitle')}>
      <EmptyState title={t('library.emptyTitle')}>{t('library.emptyText')}</EmptyState>
    </Page>
  );
}

export function HouseholdPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('household.pageTitle')}>
      <EmptyState title={t('household.emptyTitle')}>{t('household.emptyText')}</EmptyState>
    </Page>
  );
}

export function PracticePage() {
  const { t } = useTranslation();
  return (
    <Page title={t('practice.pageTitle')}>
      <EmptyState title={t('practice.emptyTitle')}>{t('practice.emptyText')}</EmptyState>
    </Page>
  );
}

export function BooksPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('books.pageTitle')} inMore>
      <EmptyState title={t('books.emptyTitle')}>{t('books.emptyText')}</EmptyState>
    </Page>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { signOut } = useSession();
  const [problem, setProblem] = useState<Problem>();
  return (
    <Page
      title={t('settings.pageTitle')}
      inMore
      action={
        <Button onClick={() => void signOut().then(setProblem)}>{t('common.signOutButton')}</Button>
      }
    >
      {problem && <ProblemNotice problem={problem} />}
      <EmptyState title={t('settings.emptyTitle')}>{t('settings.emptyText')}</EmptyState>
    </Page>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('admin.pageTitle')} inMore>
      <EmptyState title={t('admin.emptyTitle')}>{t('admin.emptyText')}</EmptyState>
    </Page>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Page title={t('notFound.pageTitle')}>
      <EmptyState
        title={t('notFound.explanationTitle')}
        action={
          <Button onClick={() => void navigate('/')}>{t('notFound.goToLibraryButton')}</Button>
        }
      >
        {t('notFound.explanationText')}
      </EmptyState>
    </Page>
  );
}

/** Shown in place of a page that failed to draw. The router logs the error itself. */
export function BrokenPage() {
  const { t } = useTranslation();
  return (
    <Page title={t('brokenPage.pageTitle')}>
      <ErrorState
        title={t('brokenPage.errorTitle')}
        onRetry={() => {
          window.location.reload();
        }}
      >
        {t('brokenPage.errorText')}
      </ErrorState>
    </Page>
  );
}
