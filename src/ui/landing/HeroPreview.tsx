'use client';

import { m } from 'motion/react';
import type { Analysis } from '@/domain/analysis';
import { buildSegments, marksFromAnalysis } from '@/domain/highlight';
import { StatusBadge } from '@/ui/evidence/StatusBadge';
import { riseIn, staggerList } from '@/ui/animations/variants';

const PREVIEW_ROWS = 6;

/**
 * An animated document: the highlights sweep across the client's words (the evidence scanner),
 * then the findings appear one by one. Every word shown comes from a real analysis.
 */
export function HeroPreview({ analysis }: { analysis: Analysis }) {
  const segments = buildSegments(analysis.text, marksFromAnalysis(analysis));
  const marked = segments.filter((segment) => segment.kind !== null);
  const rows = [...analysis.items]
    .sort((a, b) => order(a.status) - order(b.status))
    .slice(0, PREVIEW_ROWS);
  return (
    <m.div
      className="doc-sheet w-full max-w-xl overflow-hidden"
      initial={{ opacity: 0, y: 24, rotate: 0.6 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: 0.6, delay: 0.1 }}
      role="group"
      aria-label="Example: the request “Build a modern website quickly” and what BriefReady finds"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <span className="eyebrow">Client request</span>
        <span className="muted text-xs">1 message</span>
      </div>
      <p className="px-5 py-6 font-display text-2xl font-semibold leading-snug sm:text-[1.7rem]">
        {segments.map((segment) => {
          if (segment.kind === null) return <span key={segment.start}>{segment.text}</span>;
          const delay = 500 + marked.indexOf(segment) * 450;
          return (
            <mark
              key={segment.start}
              className={`mark mark-${segment.kind} scan-mark`}
              style={{ ['--d' as string]: `${delay}ms` }}
            >
              {segment.text}
            </mark>
          );
        })}
      </p>
      <div className="grain-rule" />
      <m.ul
        className="flex flex-col gap-2 px-5 py-4"
        variants={staggerList}
        initial="hidden"
        animate="show"
        aria-label="What BriefReady found"
      >
        {rows.map((item) => (
          <m.li
            key={item.id}
            variants={riseIn}
            className="flex items-center justify-between gap-3 text-[0.95rem]"
          >
            <span className="min-w-0 truncate font-medium">{item.claim}</span>
            <StatusBadge status={item.status} />
          </m.li>
        ))}
      </m.ul>
    </m.div>
  );
}

function order(status: Analysis['items'][number]['status']): number {
  return { confirmed: 0, unclear: 1, missing: 2, needs_review: 3 }[status];
}
