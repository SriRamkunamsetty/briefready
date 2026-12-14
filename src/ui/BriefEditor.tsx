import {
  buildChecklist,
  formatBriefMarkdown,
  formatBriefPlain,
  TO_BE_CONFIRMED,
  type BriefField,
  type Provenance,
} from '@/domain/brief';
import type { Item } from '@/domain/analysis';
import { CopyButton } from './CopyButton';

const PROVENANCE_LABEL: Record<Provenance, string> = {
  request: 'From the request',
  reply: 'From the client’s reply',
  edited: 'Edited by you',
  tbc: 'Not confirmed yet',
};

interface Props {
  fields: BriefField[];
  items: Item[];
  onChange: (id: BriefField['id'], value: string) => void;
  announce: (message: string) => void;
}

export function BriefEditor({ fields, items, onChange, announce }: Props) {
  const checklist = buildChecklist(fields, items);
  return (
    <div>
      <p className="mb-4 text-sm text-muted">
        Built only from confirmed details. Anything else reads “{TO_BE_CONFIRMED}”. You can edit any
        field; edited fields are labelled as yours.
      </p>
      <div className="flex flex-col gap-4">
        {fields.map((field) => {
          const inputId = `brief-${field.id}`;
          const hintId = `${inputId}-hint`;
          return (
            <div key={field.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <label htmlFor={inputId} className="font-semibold">
                  {field.label}
                </label>
                <span
                  id={hintId}
                  className="text-sm text-muted"
                  data-testid={`provenance-${field.id}`}
                >
                  {PROVENANCE_LABEL[field.provenance]}
                </span>
              </div>
              <textarea
                id={inputId}
                className="field mt-1"
                rows={field.value !== null && field.value.length > 60 ? 3 : 1}
                value={field.value ?? ''}
                placeholder={TO_BE_CONFIRMED}
                aria-describedby={hintId}
                onChange={(event) => onChange(field.id, event.target.value)}
              />
              {field.quote !== null && field.provenance !== 'edited' && (
                <p className="quote text-sm">
                  Client wrote: <q>{field.quote}</q>
                </p>
              )}
            </div>
          );
        })}
      </div>

      <h4 className="mt-6 text-lg font-bold">Checklist</h4>
      <ul className="mt-2 flex flex-col gap-1" data-testid="checklist">
        {checklist.map((line) => (
          <li key={line} className="flex gap-2">
            <span aria-hidden="true">☐</span>
            <span>{line.replace(/^\[ \] /, '')}</span>
          </li>
        ))}
      </ul>

      <div className="mt-5 flex flex-wrap gap-3">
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
      </div>
    </div>
  );
}
