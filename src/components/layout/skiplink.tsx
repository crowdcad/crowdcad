'use client';

/**
 * The first thing Tab reaches on every page: jumps past the navbar to the page's <main> (WCAG 2.4.1). Hidden until
 * it has focus. It finds <main> itself, so pages need no id.
 */
export default function SkipLink() {
  return (
    <button
      type="button"
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[1000] focus:bg-accent focus:px-4 focus:py-2 focus:font-semibold focus:text-accent-foreground"
      onClick={() => {
        const main = document.querySelector<HTMLElement>('main');
        if (!main) return;
        if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
        main.style.outline = 'none'; // the whole page: nothing to point at
        main.focus({ preventScroll: true });
        main.scrollIntoView();
      }}
    >
      Skip to content
    </button>
  );
}
