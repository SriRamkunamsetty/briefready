'use client';

import { m } from 'motion/react';
import { CheckSquare, ClipboardCheck, Pencil, Printer, Quote, Reply, Square } from 'lucide-react';
import {
  buildChecklist,
  formatBriefMarkdown,
  formatBriefPlain,
  TO_BE_CONFIRMED,
  type BriefField,
  type Provenance,
} from '@/domain/brief';
import type { Item } from '@/domain/analysis';
import { CopyButton } from '@/ui/components/CopyButton';

const PROVENANCE_LABEL: Record<Provenance, string> = {
  request: 'From the request',
  reply: 'From the client’s reply',
  edited: 'Edited by you',
  tbc: 'Not confirmed yet',
};

const PROVENANCE_STYLE: Record<Provenance, string> = {
  request: 'badge-confirmed',
  reply: 'badge-neutral',
  edited: 'badge-unclear',
  tbc: 'badge-missing',
};

function ProvenanceIcon({ provenance }: { provenance: Provenance }) {
  const props = { size: 13, strokeWidth: 2.4, 'aria-hidden': true } as const;
  if (provenance === 'request') return <Quote {...props} />;
  if (provenance === 'reply') return <Reply {...props} />;
  if (provenance === 'edited') return <Pencil {...props} />;
  return <Square {...props} />;
}

interface Props {
  fields: BriefField[];
  items: Item[];
  onChange: (id: BriefField['id'], value: string) => void;
  announce: (message: string) => void;
}

export function BriefEditor({ fields, items, onChange, announce }: Props) {
  const checklist = buildChecklist(fields, items);
  return (
    <div className="flex flex-col gap-8">
      <p className="muted max-w-2xl text-sm">
        Built only from confirmed details. Anything else reads “{TO_BE_CONFIRMED}”. You can edit any
        field; edited fields are labelled as yours.
      </p>

      <div className="grid gap-4 md:grid-cols-2">
        {fields.map((field) => {
          const inputId = `brief-${field.id}`;
          const hintId = `${inputId}-hint`;
          return (
            <div key={field.id} className="card-flat flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <label htmlFor={inputId} className="font-display font-bold">
                  {field.label}
                </label>
                {/* Re-keyed so the label animates when provenance changes. */}
                <m.span
                  key={field.provenance}
                  id={hintId}
                  data-testid={`provenance-${field.id}`}
                  className={`badge ${PROVENANCE_STYLE[field.provenance]}`}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.25 }}
                >
                  <ProvenanceIcon provenance={field.provenance} />
                  {PROVENANCE_LABEL[field.provenance]}
                </m.span>
              </div>
              <textarea
                id={inputId}
                className="field"
                rows={field.value !== null && field.value.length > 60 ? 3 : 2}
                value={field.value ?? ''}
                placeholder={TO_BE_CONFIRMED}
                aria-describedby={hintId}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
              {field.quote !== null && field.provenance !== 'edited' && (
                <p className="muted text-sm">
                  Client wrote: <q className="font-medium text-ink">{field.quote}</q>
                </p>
              )}
            </div>
          );
        })}
      </div>

      <section aria-labelledby="checklist-heading" className="card-flat">
        <h3 id="checklist-heading" className="t-card flex items-center gap-2">
          <ClipboardCheck size={20} aria-hidden="true" />
          Deliverables checklist
        </h3>
        <p className="muted mt-1 text-sm">
          Built from confirmed details only. Open decisions stay marked.
        </p>
        <ul className="mt-3 flex flex-col gap-2" data-testid="checklist">
          {checklist.map((line) => (
            <li key={line} className="flex gap-2.5">
              <CheckSquare
                size={18}
                aria-hidden="true"
                className="mt-1 flex-none text-[var(--ink-2)]"
              />
              <span>{line.replace(/^\[ \] /, '')}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap gap-3">
        <CopyButton
          label="Copy brief as text"
          text={formatBriefPlain(fields, checklist)}
          announce={announce}
        />
        <CopyButton
          label="Copy brief as Markdown"
          text={formatBriefMarkdown(fields, checklist)}
          announce={announce}
        />
        <button type="button" className="btn" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" />
          Print or save as PDF
        </button>
      </div>

      {/* Shown only when printing: the page print styles hide everything else. */}
      <div className="print-sheet" data-testid="print-sheet">
        <h2>Project brief</h2>
        <p>
          Built only from details the client confirmed. Anything else reads “{TO_BE_CONFIRMED}”.
        </p>
        <dl>
          {fields.map((field) => (
            <div key={field.id}>
              <dt>{field.label}</dt>
              <dd>{field.value ?? TO_BE_CONFIRMED}</dd>
            </div>
          ))}
        </dl>
        <h3>Deliverables checklist</h3>
        <ul>
          {checklist.map((line) => (
            <li key={line}>{line.replace(/^\[ \] /, '☐ ')}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
