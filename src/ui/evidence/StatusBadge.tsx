import { Check, CircleDashed, CircleHelp, TriangleAlert } from 'lucide-react';
import type { Status } from '@/domain/analysis';

export const STATUS_LABEL: Record<Status, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  needs_review: 'Needs review',
};

/** The icon shape differs per status, so the badge never relies on colour alone. */
export function StatusIcon({ status, size = 14 }: { status: Status; size?: number }) {
  const props = { size, strokeWidth: 2.4, 'aria-hidden': true, focusable: false } as const;
  switch (status) {
    case 'confirmed':
      return <Check {...props} />;
    case 'unclear':
      return <CircleHelp {...props} />;
    case 'missing':
      return <CircleDashed {...props} />;
    case 'needs_review':
      return <TriangleAlert {...props} />;
  }
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge badge-${status}`}>
      <StatusIcon status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}
