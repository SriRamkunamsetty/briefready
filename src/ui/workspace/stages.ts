import type { Analysis } from '@/domain/analysis';
import type { BriefField } from '@/domain/brief';
import { summarizeRun } from '@/domain/summary';

export type StageId = 'rules' | 'model' | 'verify' | 'reconcile' | 'brief';
export type StageState = 'pending' | 'active' | 'done' | 'skipped' | 'failed';

export interface StageInfo {
  state: StageState;
  detail: string;
}

export const STAGE_ORDER: StageId[] = ['rules', 'model', 'verify', 'reconcile', 'brief'];

export const STAGE_TITLE: Record<StageId, string> = {
  rules: 'Scanning vague terms',
  model: 'Analysing project requirements',
  verify: 'Checking source citations',
  reconcile: 'Reconciling results',
  brief: 'Preparing the brief',
};

export type StageMap = Record<StageId, StageInfo>;

export function initialStages(rulesOnly: boolean): StageMap {
  return {
    rules: { state: 'active', detail: 'Reading your request in the browser.' },
    model: rulesOnly
      ? { state: 'skipped', detail: 'Skipped: rules-only mode keeps your text in the browser.' }
      : { state: 'pending', detail: 'Sent to Google’s Gemini API after the rule scan.' },
    verify: { state: 'pending', detail: 'Runs when the analysis comes back.' },
    reconcile: { state: 'pending', detail: 'Runs when the analysis comes back.' },
    brief: { state: 'pending', detail: 'Runs when the analysis comes back.' },
  };
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Final state of every stage, described from what the analysis actually contains. Called only
 * after the analysis exists, so no stage is ever shown as complete before its work has happened.
 */
export function finishedStages(
  analysis: Analysis,
  fields: BriefField[],
  modelFailed: boolean,
): StageMap {
  const summary = summarizeRun(analysis, fields);
  const ai = analysis.mode === 'ai';
  return {
    rules: {
      state: 'done',
      detail: `${plural(summary.vagueTerms, 'vague term', 'vague terms')} flagged.`,
    },
    model: ai
      ? {
          state: 'done',
          detail: `${plural(summary.modelPoints, 'point', 'points')} returned and shape-checked.`,
        }
      : modelFailed
        ? {
            state: 'failed',
            detail: 'The server could not be reached. The rule check was used instead.',
          }
        : { state: 'skipped', detail: 'Skipped: rules-only mode keeps your text in the browser.' },
    verify: {
      state: 'done',
      detail: ai
        ? `${summary.quotesVerified} verified in your text; ${summary.sentToReview} sent to review.`
        : 'Quotes come straight from your text, so each one is found by position.',
    },
    reconcile: {
      state: 'done',
      detail: ai
        ? `${plural(summary.singleCheck, 'point', 'points')} found by one check only.`
        : 'Only one check ran, so fewer points can be Confirmed.',
    },
    brief: {
      state: 'done',
      detail: `${summary.briefFilled} of ${summary.briefTotal} fields filled; the rest read “To be confirmed”.`,
    },
  };
}
