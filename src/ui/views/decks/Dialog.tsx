// Modal dialog (§10.4 confirm dialog): labelled, focus moves into it and returns on close,
// Tab stays inside, Escape closes it. Shared by the deck dialogs.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef } from 'preact/hooks';

export interface DialogProps {
  title: string;
  onClose: () => void;
  children: ComponentChildren;
}

let dialogs = 0;

const FOCUSABLE = 'input, button:not([disabled]), a[href], select, textarea, [tabindex]:not([tabindex="-1"])';

export function Dialog({ title, onClose, children }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useMemo(() => {
    dialogs += 1;
    return `dialog-title-${String(dialogs)}`;
  }, []);

  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const element = panel.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = element?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? element)?.focus();
    element?.addEventListener('keydown', onKeyDown);
    return () => {
      element?.removeEventListener('keydown', onKeyDown);
      opener?.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close.current();
      return;
    }
    if (event.key !== 'Tab' || !panel.current) return;
    const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div class="dialog-backdrop">
      <div ref={panel} class="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
        <h3 id={titleId} class="dialog__title">
          {title}
        </h3>
        {children}
      </div>
    </div>
  );
}
