import type { Analysis } from './analysis';
import type { BriefField } from './brief';

/** Plain counts describing what each analysis stage actually did. Shown in the stage tracker. */
export interface RunSummary {
  /** Vague terms the fixed rule scan flagged. */
  vagueTerms: number;
  /** Points the AI returned that survived shape checks (0 in rules-only mode). */
  modelPoints: number;
  /** AI points whose quote was found in the request by code. */
  quotesVerified: number;
  /** Points sent to Needs review because a quote could not be verified. */
  sentToReview: number;
  /** Points that only one of the two checks found. */
  singleCheck: number;
  briefFilled: number;
  briefTotal: number;
}

export function summarizeRun(analysis: Analysis, fields: BriefField[]): RunSummary {
  const byModel = analysis.items.filter((item) => item.foundBy.includes('ai'));
  return {
    vagueTerms: analysis.hits.length,
    modelPoints: byModel.length,
    quotesVerified: byModel.filter(
      (item) => item.quote !== null && item.spans.length > 0 && item.status !== 'needs_review',
    ).length,
    sentToReview: analysis.counts.needs_review,
    singleCheck: analysis.items.filter(
      (item) => item.status !== 'missing' && item.foundBy.length === 1,
    ).length,
    briefFilled: fields.filter((field) => field.value !== null).length,
    briefTotal: fields.length,
  };
}
