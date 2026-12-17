import type { Analysis } from '@/domain/analysis';
import { buildSegments, marksFromAnalysis, type MarkKind } from '@/domain/highlight';

const READER_LABEL: Record<MarkKind, string> = {
  confirmed: 'Confirmed: ',
  unclear: 'Unclear: ',
  vague: 'Vague term: ',
  needs_review: 'Needs review: ',
};

/**
 * The request as the tool read it. Highlighted stretches are the exact words the checks
 * pointed at. Each carries a visually hidden label so the meaning survives without colour or sight.
 */
export function HighlightedRequest({ analysis }: { analysis: Analysis }) {
  const segments = buildSegments(analysis.text, marksFromAnalysis(analysis));
  return (
    <div>
      <p
        id="request-text"
        data-testid="highlighted-request"
        className="whitespace-pre-wrap break-words text-lg leading-8"
      >
        {segments.map((segment) =>
          segment.kind === null ? (
            <span key={segment.start}>{segment.text}</span>
          ) : (
            <mark
              key={segment.start}
              tabIndex={-1}
              data-marks={segment.markIds.join(' ')}
              className={`mark mark-${segment.kind}`}
            >
              <span className="sr-only">{READER_LABEL[segment.kind]}</span>
              {segment.text}
            </mark>
          ),
        )}
      </p>
      <ul
        className="muted mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-4 text-sm"
        aria-label="Highlight key"
      >
        <li>
          <mark className="mark mark-confirmed">Solid underline</mark> confirmed
        </li>
        <li>
          <mark className="mark mark-unclear">Wavy underline</mark> unclear
        </li>
        <li>
          <mark className="mark mark-vague">Dotted underline</mark> vague term
        </li>
        <li>
          <mark className="mark mark-needs_review">Double underline</mark> needs review
        </li>
      </ul>
    </div>
  );
}

/** Scrolls to and focuses the words behind a point. Returns false if none are on screen. */
export function revealInRequest(markId: string): boolean {
  const target = document.querySelector<HTMLElement>(
    `#request-text [data-marks~="${CSS.escape(markId)}"]`,
  );
  if (target === null || target.getClientRects().length === 0) return false;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
  target.focus({ preventScroll: true });
  target.classList.remove('mark-flash');
  // Restart the 500 ms fade even when the same words are chosen twice in a row.
  void target.offsetWidth;
  target.classList.add('mark-flash');
  window.setTimeout(() => target.classList.remove('mark-flash'), 1800);
  return true;
}
