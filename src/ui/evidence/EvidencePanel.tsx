'use client';

import { AnimatePresence, m } from 'motion/react';
import { Check, Eye, GitCompareArrows, Pencil, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { Analysis, CheckSource, Item, Status } from '@/domain/analysis';
import type { BriefFieldId } from '@/domain/schema';
import { riseIn, staggerList } from '@/ui/animations/variants';
import { STATUS_LABEL, StatusBadge } from './StatusBadge';

const ORDER: Status[] = ['needs_review', 'confirmed', 'unclear', 'missing'];
type Filter = 'all' | Status;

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

interface Actions {
  fieldLabels: Partial<Record<BriefFieldId, string>>;
  onShow: (markId: string) => void;
  onEdit: (fieldId: BriefFieldId) => void;
}

/** The verification moment: the check draws itself once the quote is confirmed present. */
function VerifiedMark() {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--confirmed-fg)]">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r="7" fill="var(--confirmed-bg)" stroke="var(--confirmed-line)" />
        <m.path
          d="M4.6 8.4l2.2 2.2 4.4-4.8"
          fill="none"
          stroke="var(--confirmed-fg)"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, delay: 0.25 }}
        />
      </svg>
      Verified in your request
    </span>
  );
}

function ItemCard({ item, actions }: { item: Item; actions: Actions }) {
  const hasWords = item.spans.length > 0;
  const fieldLabel = actions.fieldLabels[item.fieldId];
  return (
    <m.li
      variants={riseIn}
      layout="position"
      className={`card-flat rail-${item.status}`}
      data-testid={`item-${item.status}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge status={item.status} />
        {fieldLabel !== undefined && (
          <span className="badge badge-neutral" data-testid="item-category">
            {fieldLabel}
          </span>
        )}
      </div>
      {item.quote !== null ? (
        <blockquote className="quote">
          <span className="quote-label">Client wrote</span>
          <q>{item.quote}</q>
        </blockquote>
      ) : null}
      <p className={`t-card ${item.quote !== null ? 'mt-3' : 'mt-2'}`}>{item.claim}</p>
      {item.status === 'needs_review' ? (
        <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--review-fg)]">
          <TriangleAlert size={16} aria-hidden="true" />
          Could not be verified
        </p>
      ) : (
        item.quote !== null &&
        hasWords && (
          <p className="mt-2">
            <VerifiedMark />
          </p>
        )
      )}
      {item.reasons.length > 0 && (
        <ul className="muted mt-2 list-disc pl-5 text-sm">
          {item.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      )}
      {item.question !== null && item.status !== 'confirmed' && (
        <p className="mt-3 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-sm">
          <span className="font-bold text-[var(--primary-ink)]">Ask: </span>
          {item.question}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="muted text-sm">
          Source: {item.status === 'missing' ? 'not in the request' : 'Client request'}
          {item.status !== 'missing' && <> · {checkedBy(item.foundBy)}</>}
        </span>
        <span className="flex flex-wrap gap-2 sm:ml-auto">
          {hasWords && (
            <button type="button" className="btn btn-small" onClick={() => actions.onShow(item.id)}>
              <Eye size={16} aria-hidden="true" />
              Show in request
              <span className="sr-only"> for {item.claim}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-small btn-ghost"
            onClick={() => actions.onEdit(item.fieldId)}
          >
            <Pencil size={16} aria-hidden="true" />
            Edit in brief
            <span className="sr-only"> for {item.claim}</span>
          </button>
        </span>
      </div>
    </m.li>
  );
}

export function EvidencePanel({ analysis, ...actions }: { analysis: Analysis } & Actions) {
  const [filter, setFilter] = useState<Filter>('all');
  const visible = ORDER.filter((status) => filter === 'all' || filter === status).filter((status) =>
    analysis.items.some((item) => item.status === status),
  );
  const filters: Filter[] = [
    'all',
    ...ORDER.filter((status) => status !== 'needs_review' || analysis.counts.needs_review > 0),
  ];
  const countFor = (value: Filter) =>
    value === 'all' ? analysis.items.length : analysis.counts[value];

  return (
    <div className="flex flex-col gap-8">
      <div role="group" aria-label="Filter points by status" className="flex flex-wrap gap-2">
        {filters.map((value) => (
          <button
            key={value}
            type="button"
            className="chip"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === 'all' ? 'All' : STATUS_LABEL[value]}
            <span aria-hidden="true">{countFor(value)}</span>
            <span className="sr-only"> ({countFor(value)})</span>
          </button>
        ))}
      </div>

      {filter === 'all' && analysis.conflicts.length > 0 && (
        <section aria-labelledby="conflict-heading">
          <h3 id="conflict-heading" className="t-card flex items-center gap-2">
            <GitCompareArrows size={18} aria-hidden="true" />
            Contradictions <span className="muted">({analysis.conflicts.length})</span>
          </h3>
          <p className="muted mb-3 text-sm">
            The request gives two different answers to the same question. Neither is confirmed until
            the client says which one applies.
          </p>
          <ul className="flex flex-col gap-3" data-testid="conflicts">
            {analysis.conflicts.map((conflict) => {
              const item = analysis.items.find(
                (candidate) => candidate.decisionId === conflict.decisionId,
              );
              return (
                <li key={conflict.id} className="card-flat rail-unclear" data-testid="conflict">
                  <span className="badge badge-neutral">{conflict.label}</span>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    {conflict.sides.map((side, index) => (
                      <blockquote key={side.start} className="quote">
                        <span className="quote-label">
                          {index === 0 ? 'Says' : 'But also says'}
                        </span>
                        <q>{side.quote}</q>
                      </blockquote>
                    ))}
                  </div>
                  <p className="mt-3 rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-sm">
                    <span className="font-bold text-[var(--primary-ink)]">Ask: </span>
                    {conflict.question}
                  </p>
                  {item !== undefined && (
                    <p className="mt-3">
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => actions.onShow(item.id)}
                      >
                        <Eye size={16} aria-hidden="true" />
                        Show both in request
                        <span className="sr-only"> for {conflict.label}</span>
                      </button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {filter === 'all' && analysis.hits.length > 0 && (
        <section aria-labelledby="vague-heading">
          <h3 id="vague-heading" className="t-card">
            Vague terms <span className="muted">({analysis.hits.length})</span>
          </h3>
          <p className="muted mb-3 text-sm">
            Words that sound clear but mean different things to different people. Each one becomes a
            question.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2" data-testid="vague-terms">
            {analysis.hits.map((hit, index) => (
              <li key={`${hit.start}-${hit.term}`} className="card-flat">
                <button
                  type="button"
                  className="chip"
                  onClick={() => actions.onShow(`vague-${index}`)}
                  aria-label={`Show “${hit.term}” in the request`}
                >
                  <mark className="mark mark-vague">{hit.term}</mark>
                  <Eye size={14} aria-hidden="true" />
                </button>
                <p className="muted mt-2 text-sm">{hit.reason}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <AnimatePresence mode="popLayout" initial={false}>
        {visible.map((status) => {
          const items = analysis.items.filter((item) => item.status === status);
          return (
            <m.section
              key={`${filter}-${status}`}
              aria-labelledby={`group-${status}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
            >
              <h3 id={`group-${status}`} className="t-card flex items-center gap-2">
                {status === 'confirmed' && <Check size={18} aria-hidden="true" />}
                {STATUS_LABEL[status]} <span className="muted">({items.length})</span>
              </h3>
              <p className="muted mb-3 text-sm">{SECTION_HELP[status]}</p>
              <m.ul
                className="flex flex-col gap-3"
                variants={staggerList}
                initial="hidden"
                animate="show"
              >
                {items.map((item) => (
                  <ItemCard key={item.id} item={item} actions={actions} />
                ))}
              </m.ul>
            </m.section>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
