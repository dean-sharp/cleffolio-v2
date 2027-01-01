import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';

interface DialogProps {
  title: string;
  children: ReactNode;
  /** The buttons, with the one that changes nothing first. */
  actions: ReactNode;
  /** Called when Escape or the device's back gesture asks to close it. */
  onClose: () => void;
  /** Keeps it open, so that the answer to what was pressed in it shows here and nowhere else. */
  isBusy?: boolean;
}

/** Open for as long as it is rendered: `{asking && <Dialog … />}`. */
export function Dialog({ title, children, actions, onClose, isBusy = false }: DialogProps) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);

  // A layout effect, because closing gives focus back to the button that opened the dialog, and
  // that only works while the dialog is still in the page.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        // A file input inside the dialog sends this too, when its picker is closed.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        if (!isBusy) onClose();
      }}
      onClose={(event) => {
        // The browser may close it without asking first. The event is late, so it may be open again.
        const dialog = event.currentTarget;
        if (event.target !== dialog || dialog.open) return;
        if (!isBusy) onClose();
        else if (dialog.isConnected) dialog.showModal();
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="dialog-body">{children}</div>
      <div className="dialog-actions">{actions}</div>
    </dialog>
  );
}
