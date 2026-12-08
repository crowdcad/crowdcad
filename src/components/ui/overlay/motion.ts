/**
 * The one set of enter/exit motions for everything that opens over the page: short tweens, never a spring, so
 * nothing bounces or overshoots. Dropdowns and drop panels slide 8px from their button; sheets slide 16px in from
 * the right edge; dialogs only fade.
 */
export const panelMotion = {
  initial: { opacity: 0, y: -8, scale: 0.98 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: -8, scale: 0.98 },
  transition: { duration: 0.16, ease: 'easeOut' },
} as const;

export const sheetMotion = {
  initial: { opacity: 0, x: 16 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: 16 },
  transition: { duration: 0.18, ease: 'easeOut' },
} as const;

/** For HeroUI's Modal, whose motionProps take `variants` (enter/exit). */
export const dialogMotion = {
  variants: {
    enter: { opacity: 1, transition: { duration: 0.12, ease: 'easeOut' } },
    exit: { opacity: 0, transition: { duration: 0.1, ease: 'easeIn' } },
  },
} as const;
