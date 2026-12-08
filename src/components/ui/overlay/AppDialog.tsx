'use client';
/**
 * The one centred dialog, for the few moments that should stop the page: signing in, a demo account's warning,
 * ending an event, declaring an MCI, an event-wide delete. Top-centre, a plain dark backdrop (never a blur, which
 * repaints the page every frame), and it only fades. Children are HeroUI's ModalHeader / ModalBody / ModalFooter,
 * or a function of `close` like ModalContent's.
 */
import React from 'react';
import { Modal, ModalContent, type ModalProps } from '@heroui/react';
import { dialogMotion } from './motion';
import { OverlayKindContext } from './kind';

export interface AppDialogProps {
  isOpen: boolean;
  onClose: () => void;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  size?: ModalProps['size'];
  /** False to keep it open until its own buttons close it. */
  isDismissable?: boolean;
  /** Shows the corner close button (off by default: dialogs close from their footer). */
  showClose?: boolean;
  scrollInside?: boolean;
  testId?: string;
  className?: string;
}

export default function AppDialog({ isOpen, onClose, children, size = 'md', isDismissable = true, showClose = false, scrollInside = false, testId, className = '' }: AppDialogProps) {
  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      placement="top-center"
      backdrop="opaque"
      size={size}
      radius="lg"
      isDismissable={isDismissable}
      isKeyboardDismissDisabled={!isDismissable}
      hideCloseButton={!showClose}
      motionProps={dialogMotion}
      {...(scrollInside ? { scrollBehavior: 'inside' as const } : {})}
      classNames={{
        base: `mt-16 rounded-lg border border-surface-liner bg-surface-deepest text-surface-light sm:mt-20 ${className}`,
        backdrop: 'bg-black/60',
        header: 'pb-0 text-xl font-semibold text-surface',
        footer: 'pt-0',
        closeButton: 'rounded-lg text-surface-faint hover:bg-surface-liner',
      }}
    >
      <ModalContent data-testid={testId}>
        {(close) => <OverlayKindContext.Provider value="dialog">{typeof children === 'function' ? children(close) : children}</OverlayKindContext.Provider>}
      </ModalContent>
    </Modal>
  );
}
