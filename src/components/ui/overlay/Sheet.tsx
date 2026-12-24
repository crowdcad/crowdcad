'use client';
/**
 * A sheet: a working view docked to the right edge under the navbar (the posting schedule, adding a call, an
 * import, a venue location's settings). It covers the dispatch board's right panel, never the call and team
 * columns, and dims nothing, so the board stays live beside it. Slides 16px in from the right (motion.ts).
 * Escape or its close button shuts it; a sheet opened from another closes first. Below 768px it fills the width.
 *
 *   <Sheet isOpen={open} onClose={close} title="Schedule" width="xl" footer={…}>…</Sheet>
 */
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from '@/components/ui/icons';
import { sheetMotion } from './motion';
import { OverlayKindContext } from './kind';

export type SheetWidth = 'md' | 'lg' | 'xl';

const WIDTHS: Record<SheetWidth, string> = {
  md: 'md:w-[480px]',
  lg: 'md:w-[720px]',
  xl: 'md:w-[min(1040px,75vw)]',
};

/** Open sheets, newest last: only the newest answers Escape. */
const stack: string[] = [];

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Left out when the children lay the sheet out with SheetHeader / SheetBody / SheetFooter. */
  title?: React.ReactNode;
  /** Beside the title, before the close button (Clear, Autofill, …). */
  actions?: React.ReactNode;
  /** Or a function of `close`, like HeroUI's ModalContent. */
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Pinned along the bottom, right-aligned. */
  footer?: React.ReactNode;
  width?: SheetWidth;
  /** False while something runs that Escape shouldn't cancel. */
  isDismissable?: boolean;
  testId?: string;
  bodyClassName?: string;
  /** Wraps header, body and footer, e.g. in a <form>. */
  wrap?: (inner: React.ReactNode) => React.ReactNode;
}

export default function Sheet({ isOpen, onClose, title, actions, children, footer, width = 'md', isDismissable = true, testId, bodyClassName = '', wrap }: SheetProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const ref = useRef<HTMLDivElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismissRef = useRef(isDismissable);
  dismissRef.current = isDismissable;

  // What had focus as the sheet opened, read before an autoFocus field inside takes it: focus goes back there.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (isOpen !== wasOpen.current) {
    wasOpen.current = isOpen;
    if (isOpen && typeof document !== 'undefined') opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!isOpen) return;
    stack.push(id);
    const node = ref.current;
    const before = opener.current;
    // Focus what the sheet asks for (autoFocus), else the sheet itself, once it is on screen.
    const t = window.setTimeout(() => {
      const el = ref.current;
      if (!el || el.contains(document.activeElement)) return;
      const first = el.querySelector<HTMLElement>('[autofocus], [data-autofocus]');
      (first ?? el).focus({ preventScroll: true });
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || stack[stack.length - 1] !== id || !dismissRef.current) return;
      // A modal dialog above the sheet answers its own Escape.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
      const i = stack.lastIndexOf(id);
      if (i >= 0) stack.splice(i, 1);
      // On the page itself: its button was disabled as it submitted, which drops focus.
      const now = document.activeElement;
      if (before?.isConnected && (!now || now === document.body || node?.contains(now))) before.focus({ preventScroll: true });
    };
  }, [isOpen, id]);

  if (!mounted) return null;

  const body = typeof children === 'function' ? children(onClose) : children;
  const close = () => {
    if (isDismissable) onClose();
  };
  const inner =
    title === undefined ? (
      body
    ) : (
      <>
        <SheetHeader actions={actions}>{title}</SheetHeader>
        <SheetBody className={bodyClassName}>{body}</SheetBody>
        {footer ? <SheetFooter>{footer}</SheetFooter> : null}
      </>
    );

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="sheet"
          ref={ref}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-overlay-panel=""
          data-sheet=""
          data-testid={testId}
          {...sheetMotion}
          className={`fixed inset-x-0 bottom-0 top-14 z-40 flex flex-col border-l border-surface-liner bg-surface-deepest text-surface-light shadow-2xl outline-none md:left-auto md:right-0 ${WIDTHS[width]}`}
        >
          <OverlayKindContext.Provider value="sheet">
            <SheetContext.Provider value={{ titleId, close, testId }}>{wrap ? wrap(inner) : inner}</SheetContext.Provider>
          </OverlayKindContext.Provider>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

const SheetContext = createContext<{ titleId: string; close: () => void; testId?: string }>({ titleId: '', close: () => {} });

/** The sheet's title bar (its accessible name), with actions and the close button at its right end. */
export function SheetHeader({ children, actions, className = '' }: { children?: React.ReactNode; actions?: React.ReactNode; className?: string }) {
  const { titleId, close, testId } = useContext(SheetContext);
  return (
    <header className={`flex shrink-0 items-center justify-between gap-2 border-b border-surface-liner px-4 py-3 ${className}`}>
      <h2 id={titleId} className="min-w-0 truncate text-lg font-semibold text-surface">
        {children}
      </h2>
      <div className="flex shrink-0 items-center gap-2">
        {actions}
        <button
          type="button"
          aria-label="Close"
          title="Close"
          onClick={close}
          className="inline-flex h-8 w-8 items-center justify-center text-surface-faint hover:bg-surface-liner hover:text-surface-light"
          data-testid={testId ? `${testId}-close` : undefined}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

/** The sheet's scrolling middle. */
export function SheetBody({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <div className={`flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 ${className}`}>{children}</div>;
}

/** The sheet's buttons, pinned along the bottom. */
export function SheetFooter({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <footer className={`flex shrink-0 items-center justify-end gap-2 border-t border-surface-liner px-4 py-3 ${className}`}>{children}</footer>;
}
