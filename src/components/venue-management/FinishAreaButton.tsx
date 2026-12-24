import React from 'react';
import { Button } from '@heroui/react';

/** Completes an area being drawn: the same as clicking its open circle, for anyone who isn't using a mouse. */
export default function FinishAreaButton({ onPress }: { onPress: () => void }) {
  return (
    <Button size="sm" className="flex-shrink-0 bg-accent text-accent-foreground" onPress={onPress} data-testid="finish-area">
      Finish area
    </Button>
  );
}
