/** The mark: a document with a verified line. Decorative; the wordmark carries the name. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true" focusable="false">
        <rect width="30" height="30" rx="9" fill="var(--primary)" />
        <path d="M9 9.5h8M9 14h12M9 18.5h6" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
        <circle cx="21.5" cy="20.5" r="4.5" fill="#fff" />
        <path
          d="M19.4 20.6l1.5 1.5 2.7-3"
          stroke="var(--primary)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
      <span className="font-display text-[1.2rem] font-extrabold tracking-tight">BriefReady</span>
    </span>
  );
}
