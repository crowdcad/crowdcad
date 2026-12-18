import React from 'react';
import { EditAction } from '@/components/settings/blocks';

export interface ReviewField {
  label: string;
  value: React.ReactNode;
}

export interface ReviewColumn {
  id: string;
  /** Matches the label of the wizard step this block summarizes. */
  label: string;
  fields: ReviewField[];
  /** A note under the block, in orange (something to look at before saving). */
  warning?: React.ReactNode;
}

const EMPTY = new Set(['', '0', 'none', '(none)', 'off', 'not set', '0 items', '0 locations', '0 teams', '0 supervisors']);

function isEmptyValue(value: React.ReactNode) {
  return typeof value === 'string' && EMPTY.has(value.trim().toLowerCase());
}

/**
 * A setup's Review step, laid out like Settings: one block per earlier step, its name on the heading line
 * with Edit (back to that step) on the right, then label / value rows. Empty things read in faint text so
 * gaps stand out. Two columns, or three when there are more than four steps.
 */
export default function ReviewColumns({ columns, onEdit }: { columns: ReviewColumn[]; onEdit?: (stepId: string) => void }) {
  const cols = columns.length > 4 ? 'lg:grid-cols-3' : 'lg:grid-cols-2';
  return (
    <div className={`grid grid-cols-1 content-start gap-x-10 gap-y-8 ${cols}`}>
      {columns.map((column) => (
        <section key={column.id} aria-label={column.label} className="min-w-0">
          <div className="flex items-center justify-between border-b border-surface-liner pb-0.5">
            <h4 className="text-base font-semibold text-surface-light">{column.label}</h4>
            {onEdit && <EditAction onClick={() => onEdit(column.id)} aria-label={`Edit ${column.label}`} data-testid={`review-edit-${column.id}`} />}
          </div>
          <dl className="grid grid-cols-[minmax(7rem,40%)_1fr]">
            {column.fields.map((field) => (
              <React.Fragment key={field.label}>
                <dt className="border-b border-surface-liner/60 py-2 text-sm text-surface-faint">{field.label}</dt>
                <dd className={`min-w-0 break-words border-b border-surface-liner/60 py-2 text-sm ${isEmptyValue(field.value) ? 'text-surface-faint/70' : 'text-surface-light'}`}>
                  {field.value}
                </dd>
              </React.Fragment>
            ))}
          </dl>
          {column.warning && <p className="mt-2 text-sm text-status-orange">{column.warning}</p>}
        </section>
      ))}
    </div>
  );
}
