import type { Analysis, Status } from './analysis';
import { getDecisions } from './checklist';
import type { DecisionId } from './schema';

/**
 * A one-line verdict on whether a request is ready to be quoted. It is a rule of thumb, not a
 * judgement of the project: the four decisions that most change price and time must be Confirmed,
 * and nothing may be contradictory or unverifiable.
 */

export type Readiness = 'ready' | 'almost' | 'not-ready';

export interface Blocker {
  decisionId: DecisionId | null;
  label: string;
  status: Status | 'contradicted';
}

export interface Verdict {
  level: Readiness;
  headline: string;
  blockers: Blocker[];
}

const CORE: DecisionId[] = ['pages', 'features', 'deadline', 'budget'];
const ALMOST_LIMIT = 2;

export function assessReadiness(analysis: Analysis): Verdict {
  const definitions = getDecisions(analysis.projectType);
  const blockers: Blocker[] = [];
  for (const decision of CORE) {
    const item = analysis.items.find((candidate) => candidate.decisionId === decision);
    if (item === undefined || item.status === 'confirmed') continue;
    const label = definitions.find((definition) => definition.id === decision)?.label ?? decision;
    const contradicted = analysis.conflicts.some((conflict) => conflict.decisionId === decision);
    blockers.push({
      decisionId: decision,
      label,
      status: contradicted ? 'contradicted' : item.status,
    });
  }
  const unverifiable = analysis.items.filter((item) => item.status === 'needs_review').length;
  if (unverifiable > 0) {
    blockers.push({
      decisionId: null,
      label: `${unverifiable} ${unverifiable === 1 ? 'point' : 'points'} that could not be verified`,
      status: 'needs_review',
    });
  }
  if (blockers.length === 0) {
    return { level: 'ready', headline: 'Ready to quote', blockers };
  }
  if (blockers.length <= ALMOST_LIMIT) {
    return {
      level: 'almost',
      headline: `Almost ready: ${blockers.length} ${blockers.length === 1 ? 'point' : 'points'} to settle first`,
      blockers,
    };
  }
  return { level: 'not-ready', headline: 'Not ready to quote: ask the client first', blockers };
}
