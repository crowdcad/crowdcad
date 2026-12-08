'use client';
/**
 * Header, body and footer for content that can sit in any overlay: a drop panel, a sheet or a dialog. They take
 * the look of whichever one holds them, so a form can move between them without changing.
 */
import React, { useContext } from 'react';
import { ModalBody, ModalFooter, ModalHeader } from '@heroui/react';
import { PanelBody, PanelFooter, PanelHeader } from './DropPanel';
import { SheetBody, SheetFooter, SheetHeader } from './Sheet';
import { OverlayKindContext } from './kind';

type Part = { children?: React.ReactNode; className?: string };

export function OverlayHeader({ children, className }: Part) {
  const kind = useContext(OverlayKindContext);
  if (kind === 'panel') return <PanelHeader className={className}>{children}</PanelHeader>;
  if (kind === 'sheet') return <SheetHeader className={className}>{children}</SheetHeader>;
  return <ModalHeader className={className}>{children}</ModalHeader>;
}

export function OverlayBody({ children, className }: Part) {
  const kind = useContext(OverlayKindContext);
  if (kind === 'panel') return <PanelBody className={className}>{children}</PanelBody>;
  if (kind === 'sheet') return <SheetBody className={className}>{children}</SheetBody>;
  return <ModalBody className={className}>{children}</ModalBody>;
}

export function OverlayFooter({ children, className }: Part) {
  const kind = useContext(OverlayKindContext);
  if (kind === 'panel') return <PanelFooter className={className}>{children}</PanelFooter>;
  if (kind === 'sheet') return <SheetFooter className={className}>{children}</SheetFooter>;
  return <ModalFooter className={className}>{children}</ModalFooter>;
}
