import type { Analysis, CheckSource, Item, Status } from '@/domain/analysis';
import { revealInRequest } from './HighlightedRequest';
import { STATUS_LABEL, StatusBadge } from './StatusBadge';

const ORDER: Status[] = ['needs_review', 'confirmed', 'unclear', 'missing'];

const SECTION_HELP: Record<Status, string> = {
  needs_review:
    'The tool could not check these against the request. Read them yourself before relying on them.',
  confirmed: 'Stated clearly, with the client’s own words found in the request.',
  unclear:
    'Mentioned, but vague, open to interpretation, or only one check found it. Ask about these.',
  missing: 'Not mentioned at all. A normal brief needs these decided before work starts.',
};

function checkedBy(sources: CheckSource[]): string {
  if (sources.includes('ai') && sources.includes('rules')) return 'AI and rule check agree';
  if (sources.includes('ai')) return 'Found by AI only';
  if (sources.includes('rules')) return 'Found by rule check only';
  return 'Checked by rules';
}

function ItemCard({ item, announce }: { item: Item; announce: (message: string) => void }) {
  return (
    <li className="card" data-testid={`item-${item.status}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <StatusBadge status={item.status} />
        <span className="font-semibold">{item.claim}</span>
      </div>
      {item.quote !== null && (
        <blockquote className="quote">
          <span className="text-sm">Client wrote: </span>
          <q>{item.quote}</q>
        </blockquote>
      )}
      {item.reasons.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {item.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {item.question !== null && item.status !== 'confirmed' && (
        <p className="mt-2 text-sm">
          <span className="font-semibold">Ask: </span>
          {item.question}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-muted">
        {item.status !== 'missing' && <span>{checkedBy(item.foundBy)}</span>}
        {item.spans.length > 0 && (
          <button
            type="button"
            className="btn btn-small"
            onClick={() =>
              announce(
                revealInRequest(item.id)
                  ? 'Showing the words in your request.'
                  : 'These words are covered by another highlight.',
              )
            }
          >
            Show in request
            <span className="sr-only"> for {item.claim}</span>
          </button>
        )}
      </div>
    </li>
  );
}

export function ReviewList({
  analysis,
  announce,
}: {
  analysis: Analysis;
  announce: (message: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6">
      {ORDER.map((status) => {
        const items = analysis.items.filter((item) => item.status === status);
        if (items.length === 0) return null;
        return (
          <section key={status} aria-labelledby={`group-${status}`}>
            <h4 id={`group-${status}`} className="text-lg font-bold">
              {STATUS_LABEL[status]} <span className="text-muted">({items.length})</span>
            </h4>
            <p className="mb-3 text-sm text-muted">{SECTION_HELP[status]}</p>
            <ul className="flex flex-col gap-3">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} announce={announce} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
