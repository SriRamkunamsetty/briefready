import { buildAnalysis, type Analysis } from '@/domain/analysis';

export const EXAMPLE_REQUEST = 'Build a modern website quickly';

/**
 * The landing page shows the product's own output, not a mock-up: this is the real rule check
 * (no AI) running on the example request. It is deterministic, so server and browser agree.
 */
export function buildExampleAnalysis(): Analysis {
  return buildAnalysis({ text: EXAMPLE_REQUEST, model: null, notices: [] });
}
