import { ListRow } from '../components/ListRow.tsx';
import { Page } from '../shell/Page.tsx';

export function MorePage() {
  return (
    <Page title="More">
      <section className="page-section">
        <h2>Saved searches</h2>
        <ul className="list">
          <ListRow title="None yet" detail="Searches you save will appear here" />
        </ul>
        <ul className="list">
          <ListRow title="Books" detail="Printed books and lesson sheets" to="/books" />
        </ul>
      </section>
      <section className="page-section">
        <h2>You</h2>
        <ul className="list">
          <ListRow title="Settings" detail="Display, practice, tags and account" to="/settings" />
          <ListRow title="Admin" detail="Users, lists and backups" to="/admin" />
        </ul>
      </section>
    </Page>
  );
}
