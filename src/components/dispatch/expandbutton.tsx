'use client';
import { ChevronDown } from '@/components/ui/icons';

/**
 * The chevron on a dispatch card whose whole header opens it on a click. This is the same action as a real
 * button, so a keyboard and a screen reader have it too (WCAG 2.1.1, 4.1.2).
 */
export default function ExpandButton({ expanded, onToggle, name }: { expanded: boolean; onToggle: () => void; name: string }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${name} details`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="flex h-6 w-6 shrink-0 items-center justify-center text-surface-light"
    >
      <ChevronDown className={`h-4 w-4 ${expanded ? 'rotate-180' : ''}`} aria-hidden />
    </button>
  );
}
