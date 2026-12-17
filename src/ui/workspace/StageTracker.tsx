'use client';

import { m } from 'motion/react';
import { Check, Minus, TriangleAlert } from 'lucide-react';
import { riseIn, staggerList } from '@/ui/animations/variants';
import { STAGE_ORDER, STAGE_TITLE, type StageMap } from './stages';

/**
 * Shows the real state of each stage. A stage turns to "done" only when the code that does that
 * work has returned, never on a timer.
 */
export function StageTracker({ stages }: { stages: StageMap }) {
  return (
    <m.ol
      className="flex flex-col gap-4"
      variants={staggerList}
      initial="hidden"
      animate="show"
      data-testid="stages"
    >
      {STAGE_ORDER.map((id) => {
        const { state, detail } = stages[id];
        return (
          <m.li
            key={id}
            variants={riseIn}
            className={`stage-${state} flex items-start gap-3`}
            data-state={state}
          >
            <span className="stage-dot" aria-hidden="true">
              {state === 'done' && <Check size={15} strokeWidth={3} />}
              {state === 'failed' && <TriangleAlert size={14} strokeWidth={2.6} />}
              {state === 'skipped' && (
                <Minus size={14} strokeWidth={3} className="text-[var(--ink-2)]" />
              )}
            </span>
            <span className="min-w-0">
              <span className="block font-display font-bold">
                {STAGE_TITLE[id]}
                <span className="sr-only"> ({state === 'active' ? 'in progress' : state})</span>
              </span>
              <span className="muted block text-sm">{detail}</span>
            </span>
          </m.li>
        );
      })}
    </m.ol>
  );
}
