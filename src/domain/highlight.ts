import type { Analysis } from './analysis';

export type MarkKind = 'confirmed' | 'unclear' | 'needs_review' | 'vague';

export interface Mark {
  id: string;
  start: number;
  end: number;
  kind: MarkKind;
}

export interface Segment {
  text: string;
  start: number;
  end: number;
  /** The mark that decides how this stretch looks; null for plain text. */
  kind: MarkKind | null;
  /** Every mark covering this stretch, so a card can find its words even when another mark wins. */
  markIds: string[];
}

/** When marks overlap, the one that asks the reader to look closer wins. */
const PRIORITY: Record<MarkKind, number> = { needs_review: 4, unclear: 3, vague: 2, confirmed: 1 };

/**
 * Splits text into non-overlapping segments for display. Pure, so the exact
 * highlighting logic is unit tested rather than left to the component.
 */
export function buildSegments(text: string, marks: Mark[]): Segment[] {
  const valid = marks
    .map((mark) => ({
      ...mark,
      start: Math.max(0, mark.start),
      end: Math.min(text.length, mark.end),
    }))
    .filter((mark) => mark.end > mark.start);
  const cuts = new Set<number>([0, text.length]);
  for (const mark of valid) {
    cuts.add(mark.start);
    cuts.add(mark.end);
  }
  const points = [...cuts].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    const covering = valid.filter((mark) => mark.start <= start && mark.end >= end);
    const top = covering.reduce<Mark | null>(
      (best, mark) => (best === null || PRIORITY[mark.kind] > PRIORITY[best.kind] ? mark : best),
      null,
    );
    const markIds = covering.map((mark) => mark.id);
    const previous = segments[segments.length - 1];
    const sameLook =
      previous !== undefined &&
      previous.kind === (top?.kind ?? null) &&
      previous.markIds.join() === markIds.join();
    if (sameLook) {
      previous.text += text.slice(start, end);
      previous.end = end;
    } else {
      segments.push({ text: text.slice(start, end), start, end, kind: top?.kind ?? null, markIds });
    }
  }
  return segments;
}

/** Marks for everything in an analysis that points at words in the request. */
export function marksFromAnalysis(analysis: Pick<Analysis, 'items' | 'hits'>): Mark[] {
  const marks: Mark[] = [];
  for (const item of analysis.items) {
    if (item.status === 'missing') continue;
    for (const span of item.spans) {
      marks.push({ id: item.id, start: span.start, end: span.end, kind: item.status });
    }
  }
  analysis.hits.forEach((hit, index) => {
    marks.push({ id: `vague-${index}`, start: hit.start, end: hit.end, kind: 'vague' });
  });
  return marks;
}
