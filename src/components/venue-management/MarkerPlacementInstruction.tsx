import React from 'react';

interface MarkerPlacementInstructionProps {
  message?: string;
  /** A button beside the words, e.g. Finish area. */
  children?: React.ReactNode;
}

export default function MarkerPlacementInstruction({
  message = 'Click on the map to place a location marker',
  children,
}: MarkerPlacementInstructionProps) {
  return (
    <div className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-lg border border-status-blue/50 bg-surface-deepest/95 px-3 py-2 pointer-events-none">
      <p className="text-xs text-status-blue" role="status">{message}</p>
      {children && <div className="pointer-events-auto flex flex-shrink-0 gap-2">{children}</div>}
    </div>
  );
}
