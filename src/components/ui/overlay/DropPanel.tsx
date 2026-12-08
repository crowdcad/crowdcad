'use client';
/**
 * A drop panel: a short form, picker or confirmation that hangs from the control that opened it, like the navbar's
 * Help. No backdrop, so the page stays in view; Escape or a press elsewhere closes it. It opens with the same short
 * tween as the board's dropdowns (motion.ts).
 *
 *   <DropPanel isOpen={open} onClose={close} title="Add team" width="lg" footer={…}>…</DropPanel>
 *
 * `anchor` names what it hangs from (a selector or an element); left out, it is the control just pressed
 * (anchor.ts), and with none of those, the navbar's right end.
 */
import React, { createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { Popover, PopoverContent } from '@heroui/react';
import { listenForPresses, resolveAnchor, type Anchor } from './anchor';
import { panelMotion } from './motion';
import { OverlayKindContext } from './kind';

listenForPresses();

export type PanelWidth = 'sm' | 'md' | 'lg' | 'xl';

const WIDTHS: Record<PanelWidth, string> = {
  sm: 'w-[min(320px,calc(100vw-1rem))]',
  md: 'w-[min(380px,calc(100vw-1rem))]',
  lg: 'w-[min(440px,calc(100vw-1rem))]',
  xl: 'w-[min(560px,calc(100vw-1rem))]',
};

/** The panel's surface, shared with anything that wants to look like one. */
export const PANEL_SURFACE = 'rounded-lg border border-surface-liner bg-surface-deep text-surface-light shadow-lg';

export interface DropPanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** Left out when the children lay the panel out with PanelHeader / PanelBody / PanelFooter. */
  title?: React.ReactNode;
  /** Right of the title (a close button, a small toggle). */
  headerEnd?: React.ReactNode;
  /** Or a function of `close`, like HeroUI's ModalContent. */
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  /** Buttons along the bottom, right-aligned. */
  footer?: React.ReactNode;
  anchor?: Anchor;
  width?: PanelWidth;
  placement?: 'bottom-end' | 'bottom-start' | 'bottom' | 'top-end' | 'top-start' | 'left-start' | 'right-start';
  /** False while something runs that a stray press shouldn't cancel. */
  isDismissable?: boolean;
  /** Kept as a fallback name when the title isn't plain text. */
  ariaLabel?: string;
  testId?: string;
  bodyClassName?: string;
}

export default function DropPanel({
  isOpen,
  onClose,
  title,
  headerEnd,
  children,
  footer,
  anchor,
  width = 'md',
  placement = 'bottom-end',
  isDismissable = true,
  ariaLabel,
  testId,
  bodyClassName = '',
}: DropPanelProps) {
  const titleId = useId();
  const anchorRef = useRef<HTMLElement | null>(null);
  const cornerRef = useRef<HTMLSpanElement | null>(null);
  // The anchor is settled when the panel opens, a frame later if the first look finds nothing (a menu item that
  // closed its menu hands focus back to the menu's button in that frame).
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setReady(false);
      return;
    }
    const settle = (last: boolean) => {
      const el = resolveAnchor(anchor);
      if (!el && !last) return false;
      anchorRef.current = el ?? cornerRef.current;
      setReady(true);
      return true;
    };
    if (settle(false)) return;
    const id = requestAnimationFrame(() => settle(true));
    return () => cancelAnimationFrame(id);
  }, [isOpen, anchor]);

  const fromCorner = ready && anchorRef.current === cornerRef.current;
  const body = typeof children === 'function' ? children(onClose) : children;

  return (
    <>
      {/* The navbar's right end: where a panel with nothing to hang from opens. */}
      <span ref={cornerRef} aria-hidden className="pointer-events-none fixed right-4 top-14 h-px w-px" />
      <Popover
        isOpen={isOpen && ready}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        triggerRef={anchorRef as React.RefObject<HTMLElement>}
        placement={fromCorner ? 'bottom-end' : placement}
        offset={6}
        isDismissable={isDismissable}
        isKeyboardDismissDisabled={!isDismissable}
        shouldCloseOnScroll={false}
        shouldBlockScroll={false}
        motionProps={panelMotion}
      >
        <span hidden />
        <PopoverContent
          className={`${WIDTHS[width]} ${PANEL_SURFACE} items-stretch gap-0 p-0`}
          aria-labelledby={ariaLabel ? undefined : titleId}
          aria-label={ariaLabel}
          data-overlay-panel=""
          data-testid={testId}
        >
          <OverlayKindContext.Provider value="panel">
          <TitleId.Provider value={titleId}>
            {title === undefined && !headerEnd ? (
              body
            ) : (
              <>
                <PanelHeader end={headerEnd}>{title}</PanelHeader>
                <PanelBody className={bodyClassName}>{body}</PanelBody>
                {footer ? <PanelFooter>{footer}</PanelFooter> : null}
              </>
            )}
          </TitleId.Provider>
          </OverlayKindContext.Provider>
        </PopoverContent>
      </Popover>
    </>
  );
}

const TitleId = createContext<string | undefined>(undefined);

/** The panel's title line (its accessible name), with anything at its right end. */
export function PanelHeader({ children, end, className = '' }: { children?: React.ReactNode; end?: React.ReactNode; className?: string }) {
  const id = useContext(TitleId);
  return (
    <div className={`flex items-center justify-between gap-2 px-3 pt-3 ${className}`}>
      <div id={id} className="min-w-0 text-base font-semibold text-surface">
        {children}
      </div>
      {end}
    </div>
  );
}

/** The panel's scrolling middle. */
export function PanelBody({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <div className={`flex max-h-[min(70vh,640px)] flex-col gap-3 overflow-y-auto px-3 py-3 ${className}`}>{children}</div>;
}

/** The panel's buttons, right-aligned under a rule. */
export function PanelFooter({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <div className={`flex items-center justify-end gap-2 border-t border-surface-liner px-3 py-2 ${className}`}>{children}</div>;
}
