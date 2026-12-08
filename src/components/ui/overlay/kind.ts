import { createContext } from 'react';

/** Which overlay the parts in it belong to, so OverlayHeader / OverlayBody / OverlayFooter (parts.tsx) match it. */
export type OverlayKind = 'panel' | 'sheet' | 'dialog';
export const OverlayKindContext = createContext<OverlayKind>('dialog');
