import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { Button, IconButton } from '../src/components/Button.tsx';
import { Checkbox } from '../src/components/Checkbox.tsx';
import { Dialog } from '../src/components/Dialog.tsx';
import { Field, Select } from '../src/components/Field.tsx';
import { ListRow } from '../src/components/ListRow.tsx';
import { Logo } from '../src/components/Logo.tsx';
import { Notice } from '../src/components/Notice.tsx';
import { SegmentedControl } from '../src/components/SegmentedControl.tsx';
import { EmptyState, ErrorState, LoadingState } from '../src/components/states.tsx';
import '../src/messages/index.ts';
import '../src/styles/index.css';
import './gallery.css';

const themes = [
  { value: 'device', label: 'Match device' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

/** A file name used as a title has nowhere natural to wrap. */
const LONG_TITLE =
  'Beethoven_Sonata_No14_in_C_sharp_minor_Op27_No2_Moonlight_complete_urtext_scan_final_v2';

/** Every shared component, for the end-to-end tests and for looking at. Not part of the build. */
function Gallery() {
  const [theme, setTheme] = useState<(typeof themes)[number]['value']>('device');
  const [deleting, setDeleting] = useState<string>();
  const [finishing, setFinishing] = useState(false);
  const [noticed, setNoticed] = useState(false);
  const [retries, setRetries] = useState(0);
  const close = () => {
    setDeleting(undefined);
  };

  const finish = () => {
    setFinishing(false);
  };

  return (
    <main className="gallery">
      <h1>Components</h1>
      <section>
        <h2>Logo</h2>
        <Logo size="small" />
        <Logo size="large" />
      </section>
      <section>
        <h2>Buttons</h2>
        <div className="gallery-row">
          <Button variant="primary">Upload</Button>
          <Button>Filter</Button>
          <Button disabled>Not now</Button>
          <Button
            variant="delete"
            onClick={() => {
              setDeleting('Minuet in G');
            }}
          >
            Delete…
          </Button>
          <Button
            onClick={() => {
              setFinishing(true);
            }}
          >
            Finish…
          </Button>
          <IconButton icon="close" label="Remove tag" />
        </div>
      </section>
      <section>
        <h2>Forms</h2>
        <Field label="Title" hint="As printed on the score" placeholder="Minuet in G" />
        <Field label="Email" type="email" defaultValue="alex" error="Enter a full email address" />
        <Select label="Sort by">
          <option>Date added</option>
          <option>Title</option>
        </Select>
        <SegmentedControl label="Theme" options={themes} value={theme} onChange={setTheme} />
        <Checkbox
          label="Show in the household library"
          detail="Everyone in the household can see it"
        />
      </section>
      <section>
        <h2>Rows and notices</h2>
        <ul className="list">
          <ListRow title="Books" detail="Printed books and lesson sheets" to="/books" />
          <ListRow title="Evening" detail="3 pieces" action={<Button>Rename</Button>} />
        </ul>
        {!noticed && (
          <Notice
            title="Anna shared a piece with you"
            onDismiss={() => {
              setNoticed(true);
            }}
          >
            Canon in D
          </Notice>
        )}
        <Notice tone="attention" title="This level is in use">
          4 pieces use it.
        </Notice>
      </section>
      <section>
        <h2>Long titles</h2>
        <Button
          onClick={() => {
            setDeleting(LONG_TITLE);
          }}
        >
          Delete long title…
        </Button>
        <Notice title={LONG_TITLE} onDismiss={() => undefined}>
          {LONG_TITLE}
        </Notice>
        <Checkbox label={LONG_TITLE} detail={LONG_TITLE} />
        <Field label={LONG_TITLE} hint={LONG_TITLE} error={LONG_TITLE} />
        <Select label="Piece">
          <option>{LONG_TITLE}</option>
        </Select>
        <SegmentedControl
          label={LONG_TITLE}
          options={[...themes, { value: 'long', label: LONG_TITLE }]}
          value="light"
          onChange={() => undefined}
        />
        <Button>{LONG_TITLE}</Button>
        <ul className="list">
          <ListRow title={LONG_TITLE} action={<Button>Rename</Button>} />
          <ListRow title={LONG_TITLE} action={<Button>{LONG_TITLE}</Button>} />
        </ul>
        <EmptyState title={LONG_TITLE} action={<Button>{LONG_TITLE}</Button>}>
          {LONG_TITLE}
        </EmptyState>
      </section>
      <section>
        <h2>States</h2>
        <EmptyState title="No music yet" action={<Button variant="primary">Add music</Button>}>
          Your sheet music and tabs will appear here.
        </EmptyState>
        <LoadingState />
        <ErrorState
          title="Your library couldn’t be loaded"
          onRetry={() => {
            setRetries(retries + 1);
          }}
        >
          Tried again: {retries}
        </ErrorState>
      </section>
      {finishing && (
        <Dialog
          title="Finish practising?"
          onClose={finish}
          actions={
            <>
              <Button onClick={finish}>Carry on</Button>
              <Button onClick={finish}>Discard practice</Button>
              <Button variant="primary" onClick={finish}>
                Save practice
              </Button>
            </>
          }
        >
          <p>You have practised for 27 minutes.</p>
        </Dialog>
      )}
      {deleting && (
        <Dialog
          title={`Delete ${deleting}?`}
          onClose={close}
          actions={
            <>
              <Button onClick={close}>Keep it</Button>
              <Button variant="delete" onClick={close}>
                {deleting === LONG_TITLE ? `Delete ${LONG_TITLE}` : 'Delete for good'}
              </Button>
            </>
          }
        >
          <p>
            Its files will be removed straight away. <strong>This can’t be undone.</strong>
          </p>
        </Dialog>
      )}
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('index.html has no #root element');

createRoot(root).render(
  <StrictMode>
    <MemoryRouter>
      <Gallery />
    </MemoryRouter>
  </StrictMode>,
);
