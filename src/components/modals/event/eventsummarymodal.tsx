'use client';

import { useRouter } from 'next/navigation';
import { usePermissions } from '@/hooks/usePermissions';
import {
  Button,
} from '@heroui/react';
import DropPanel, { PanelBody, PanelFooter, PanelHeader } from '@/components/ui/overlay/DropPanel';

export interface EventSummaryModalProps {
  open: boolean;
  onClose: () => void;

  onExportCsv: () => void;

  eventId?: string;
}

export default function EventSummaryModal({
  open,
  onClose,
  onExportCsv,
  eventId,
}: EventSummaryModalProps) {
  const router = useRouter();
  const { can } = usePermissions();

  const getEventIdFromURL = (): string | undefined => {
    if (typeof window === 'undefined') return undefined;
    const m = window.location.pathname.match(/\/events\/([^/]+)/);
    return m?.[1];
  };

  const handleViewSummary = () => {
    const id = eventId || getEventIdFromURL();
    if (id) {
      router.push(`/events/${id}/summary`);
    }
    onClose();
  };

  return (
    <DropPanel isOpen={open} onClose={onClose} width="md" testId="event-summary-panel">
        <PanelHeader>
          Event Summary
        </PanelHeader>
        <PanelBody>
          <p className="text-surface-light/90 text-sm">
            View or export a summary of all dispatch activity associated with this
            event. Viewing the summary does not end the event. You can return to the
            event at any time through the venue selection page.
          </p>
        </PanelBody>
        <PanelFooter className="flex items-center justify-end gap-2">
          <Button
            onPress={onClose}
            className="px-4 py-2 hover:bg-status-red/10 border border-status-red text-status-red"
            variant="bordered"
            radius="lg"
          >
            Cancel
          </Button>
          {can('exportEventLogs') && <Button
            onPress={() => {
              onExportCsv();
              onClose();
            }}
            variant="flat"
            radius="lg"
            className="px-4 py-2 hover:bg-surface-liner text-surface-light"
          >
            Export CSV
          </Button>}
          {can('viewPastEvents') && <Button
            onPress={handleViewSummary}
            radius="lg"
            className="px-4 py-2 bg-accent hover:bg-accent/90 text-accent-foreground"
          >
            View Full Summary
          </Button>}
        </PanelFooter>
    </DropPanel>
  );
}
