import React from 'react';
import { Button } from '@heroui/react';
import { Shapes, MousePointer2 } from '@/components/ui/icons';

interface AreaModeToggleButtonProps {
  isAddAreaMode: boolean;
  onToggle: () => void;
  className?: string;
}

export default function AreaModeToggleButton({
  isAddAreaMode,
  onToggle,
  className = '',
}: AreaModeToggleButtonProps) {
  return (
    <Button data-placing-toggle={isAddAreaMode ? "on" : undefined}
      size="md"
      variant={isAddAreaMode ? 'solid' : 'bordered'}
      color={isAddAreaMode ? 'primary' : 'default'}
      onPress={onToggle}
      startContent={
        isAddAreaMode ? (
          <MousePointer2 className="h-3.5 w-3.5" />
        ) : (
          <Shapes className="h-3.5 w-3.5" />
        )
      }
      className={`${isAddAreaMode ? 'bg-accent text-accent-foreground hover:bg-accent/90' : ''} ${className}`}
    >
      {isAddAreaMode ? 'Click to Draw' : 'Add Area'}
    </Button>
  );
}
