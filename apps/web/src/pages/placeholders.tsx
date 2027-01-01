import { useState } from 'react';
import { useNavigate } from 'react-router';
import { type Problem, ProblemNotice } from '../account/problems.tsx';
import { useSession } from '../account/session.ts';
import { Button } from '../components/Button.tsx';
import { EmptyState, ErrorState } from '../components/states.tsx';
import { Page } from '../shell/Page.tsx';

// Each of these is replaced by the issue that builds the real page.

export function LibraryPage() {
  return (
    <Page title="My library">
      <EmptyState title="No music yet">Your sheet music and tabs will appear here.</EmptyState>
    </Page>
  );
}

export function HouseholdPage() {
  return (
    <Page title="Household library">
      <EmptyState title="Nothing here yet">
        Music shared with everyone in the household will appear here.
      </EmptyState>
    </Page>
  );
}

export function PracticePage() {
  return (
    <Page title="Practice">
      <EmptyState title="No practice yet">Your practice history will appear here.</EmptyState>
    </Page>
  );
}

export function BooksPage() {
  return (
    <Page title="Books" inMore>
      <EmptyState title="No books yet">
        Your printed books and lesson sheets will appear here.
      </EmptyState>
    </Page>
  );
}

export function SettingsPage() {
  const { signOut } = useSession();
  const [problem, setProblem] = useState<Problem>();
  return (
    <Page
      title="Settings"
      inMore
      action={<Button onClick={() => void signOut().then(setProblem)}>Sign out</Button>}
    >
      {problem && <ProblemNotice problem={problem} />}
      <EmptyState title="No settings yet">There is nothing to change at the moment.</EmptyState>
    </Page>
  );
}

export function AdminPage() {
  return (
    <Page title="Admin" inMore>
      <EmptyState title="Nothing to manage yet">Users and backups will appear here.</EmptyState>
    </Page>
  );
}

export function NotFoundPage() {
  const navigate = useNavigate();
  return (
    <Page title="Page not found">
      <EmptyState
        title="There is nothing at this address"
        action={<Button onClick={() => void navigate('/')}>Go to my library</Button>}
      >
        The link may be wrong, or the page may have been removed.
      </EmptyState>
    </Page>
  );
}

/** Shown in place of a page that failed to draw. The router logs the error itself. */
export function BrokenPage() {
  return (
    <Page title="Something went wrong">
      <ErrorState
        title="This page couldn’t be shown"
        onRetry={() => {
          window.location.reload();
        }}
      >
        Try again. If it keeps happening, go to another page from the menu.
      </ErrorState>
    </Page>
  );
}
