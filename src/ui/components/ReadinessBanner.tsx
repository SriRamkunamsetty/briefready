import { CircleCheck, CircleHelp, OctagonAlert } from 'lucide-react';
import type { Verdict } from '@/domain/readiness';

const ICON = { ready: CircleCheck, almost: CircleHelp, 'not-ready': OctagonAlert } as const;
const RAIL = {
  ready: 'rail-confirmed',
  almost: 'rail-unclear',
  'not-ready': 'rail-missing',
} as const;
const STATUS_WORD = {
  missing: 'not stated',
  unclear: 'unclear',
  needs_review: 'could not be verified',
  confirmed: 'confirmed',
  contradicted: 'contradicts itself',
} as const;

/** A rule-of-thumb verdict. The wording says so, so it is not mistaken for a judgement. */
export function ReadinessBanner({ verdict }: { verdict: Verdict }) {
  const Icon = ICON[verdict.level];
  return (
    <section
      aria-label="Readiness"
      className={`card-flat ${RAIL[verdict.level]} mt-5 max-w-3xl`}
      data-testid="readiness"
      data-level={verdict.level}
    >
      <p className="flex items-center gap-2 font-display text-lg font-bold">
        <Icon size={20} aria-hidden="true" />
        {verdict.headline}
      </p>
      {verdict.blockers.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-sm">
          {verdict.blockers.map((blocker) => (
            <li key={blocker.label}>
              {blocker.decisionId === null
                ? blocker.label
                : `${blocker.label}: ${STATUS_WORD[blocker.status]}`}
            </li>
          ))}
        </ul>
      )}
      <p className="muted mt-2 text-sm">
        A rule of thumb: scope size, features, deadline and budget must all be confirmed, with
        nothing contradictory. It is not a judgement of the project.
      </p>
    </section>
  );
}
