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
        className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted"
        aria-label="Highlight key"
      >
        <li>
          <mark className="mark mark-confirmed">Solid underline</mark> confirmed words
        </li>
        <li>
          <mark className="mark mark-unclear">Wavy underline</mark> unclear
        </li>
        <li>
          <mark className="mark mark-vague">Dotted underline</mark> vague term
        </li>
      </ul>
    </div>
  );
}

/** Scrolls to and focuses the words behind an item. Returns false if none are on screen. */
export function revealInRequest(itemId: string): boolean {
  const target = document.querySelector<HTMLElement>(
    `#request-text [data-marks~="${CSS.escape(itemId)}"]`,
  );
  if (!target) return false;
  target.scrollIntoView({ block: 'center' });
  target.focus({ preventScroll: true });
  target.classList.add('mark-flash');
  window.setTimeout(() => target.classList.remove('mark-flash'), 1800);
  return true;
}
