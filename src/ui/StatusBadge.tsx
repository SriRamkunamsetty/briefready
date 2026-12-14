import type { Status } from '@/domain/analysis';

export const STATUS_LABEL: Record<Status, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  needs_review: 'Needs review',
};

/** Shape differs per status, so the badge never relies on colour alone. */
function Icon({ status }: { status: Status }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
  };
  switch (status) {
    case 'confirmed':
      return (
        <svg {...common}>
          <path d="M3 8.5l3.2 3.2L13 4.8" />
        </svg>
      );
    case 'unclear':
      return (
        <svg {...common}>
          <path d="M6 6a2 2 0 1 1 3 1.7c-.7.4-1 .8-1 1.6" />
          <path d="M8 12.2v.1" />
        </svg>
      );
    case 'missing':
      return (
        <svg {...common}>
          <circle cx="8" cy="8" r="5" strokeDasharray="2.5 2.5" />
        </svg>
      );
    case 'needs_review':
      return (
        <svg {...common}>
          <path d="M8 3v6" />
          <path d="M8 12.2v.1" />
        </svg>
      );
  }
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`badge badge-${status}`}>
      <Icon status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}
