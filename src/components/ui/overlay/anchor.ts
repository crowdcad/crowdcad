'use client';
/**
 * Where a drop panel hangs from. Most panels are opened through a callback (a menu item, a status change, a
 * hotkey), so the page doesn't hand over the button; instead the last control pressed is remembered here, and a
 * panel opening right after hangs from it. A control that has since gone (a menu item) gives way to the element
 * focus went back to (the menu's button). With neither, the panel sits under the navbar's right end.
 */

let lastPressed: HTMLElement | null = null;
let pressedAt = 0;
/** A press older than this didn't open the panel (a hotkey or a timer did). */
const FRESH_MS = 2000;
let listening = false;

const CONTROL = 'button, a, [role="button"], [role="menuitem"], [role="option"], [role="tab"], input, select, textarea';

function remember(e: Event) {
  const target = e.target instanceof Element ? e.target : null;
  const el = target?.closest(CONTROL) ?? target;
  if (el instanceof HTMLElement && !el.closest('[data-overlay-panel]')) {
    lastPressed = el;
    pressedAt = Date.now();
  }
}

/** Starts remembering presses (once, in the browser). */
export function listenForPresses() {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener('pointerdown', remember, true);
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') remember(e);
    },
    true,
  );
}

const shown = (el: Element | null): el is HTMLElement => {
  if (!(el instanceof HTMLElement) || !el.isConnected || el === document.body) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};

export type Anchor = string | HTMLElement | null | undefined;

/** The element a panel opening now should hang from, or null for the navbar corner. */
export function resolveAnchor(anchor: Anchor): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  if (typeof anchor === 'string') {
    const el = document.querySelector(anchor);
    if (shown(el)) return el;
  } else if (anchor) {
    if (shown(anchor)) return anchor;
  }
  if (Date.now() - pressedAt < FRESH_MS && shown(lastPressed)) return lastPressed;
  const active = document.activeElement;
  if (shown(active) && !active.closest('[data-overlay-panel]')) return active;
  return null;
}
