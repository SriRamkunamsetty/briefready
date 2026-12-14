'use client';

import { useId, useState } from 'react';
import type { Question } from '@/domain/analysis';
import { formatQuestionsMarkdown, formatQuestionsPlain } from '@/domain/brief';
import { CopyButton } from './CopyButton';

type Format = 'plain' | 'markdown';

interface Props {
  questions: Question[];
  announce: (message: string) => void;
}

/**
 * The questions to send back, as an editable message. The text is regenerated when the list of
 * open questions changes; edits you have made are kept until then.
 */
export function QuestionsPanel({ questions, announce }: Props) {
  const [format, setFormat] = useState<Format>('plain');
  const [draft, setDraft] = useState<{ source: string; text: string } | null>(null);
  const groupId = useId();
  const generated =
    format === 'plain' ? formatQuestionsPlain(questions) : formatQuestionsMarkdown(questions);
  const value = draft !== null && draft.source === generated ? draft.text : generated;

  if (questions.length === 0) {
    return (
      <p data-testid="no-questions">
        No open questions. Every point is either confirmed or filled in.
      </p>
    );
  }

  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        Most important first, at most eight. Edit the message, then copy it.
      </p>
      <fieldset className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
        <legend className="sr-only">Message format</legend>
        {(['plain', 'markdown'] as const).map((option) => (
          <label key={option} className="flex min-h-11 items-center gap-2">
            <input
              type="radio"
              name={`${groupId}-format`}
              className="size-5"
              checked={format === option}
              onChange={() => setFormat(option)}
            />
            {option === 'plain' ? 'Chat message (WhatsApp, SMS)' : 'Markdown'}
          </label>
        ))}
      </fieldset>
      <label htmlFor={`${groupId}-text`} className="sr-only">
        Questions for the client
      </label>
      <textarea
        id={`${groupId}-text`}
        data-testid="questions-text"
        className="field"
        rows={Math.min(14, questions.length * 2 + 5)}
        value={value}
        onChange={(event) => setDraft({ source: generated, text: event.target.value })}
      />
      <div className="mt-3">
        <CopyButton label="Copy questions" text={value} announce={announce} />
      </div>
    </div>
  );
}
