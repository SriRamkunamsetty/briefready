/**
 * BriefReady brand mark: a verified brief document.
 * Customizable via `size` and CSS design tokens (--primary, --confirmed-fg).
 * Browser tab icons live in src/app/icon.svg, src/app/favicon.ico, and src/app/apple-icon.png.
 */
export function Logo({ size = 30 }: { size?: number }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <rect width="32" height="32" rx="9" fill="var(--primary)" />
        <path
          d="M8.5 9.5h10M8.5 14.5h14M8.5 19.5h7"
          stroke="#fff"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <circle cx="22.5" cy="22.5" r="6" fill="#fff" />
        <path
          d="M19.7 22.6l1.9 1.9 3.6-4"
          stroke="var(--confirmed-fg)"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
      <span className="font-display text-[1.2rem] font-extrabold tracking-tight">BriefReady</span>
    </span>
  );
}
