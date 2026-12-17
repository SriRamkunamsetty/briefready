'use client';

import { m } from 'motion/react';
import { useId, useState } from 'react';
import type { Question } from '@/domain/analysis';
import { formatQuestionsMarkdown, formatQuestionsPlain } from '@/domain/brief';
import { riseIn, staggerList } from '@/ui/animations/variants';
import { CopyButton } from '@/ui/components/CopyButton';

type Format = 'plain' | 'markdown';

interface Props {
  questions: Question[];
  announce: (message: string) => void;
}

/**
 * The questions to send back, most important first. Each can be copied alone, and the whole set
 * is an editable message. The message is regenerated when the list of open questions changes;
 * edits you have made are kept until then.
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
      <p data-testid="no-questions" className="card-flat">
        No open questions. Every point is either confirmed or filled in.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby={`${groupId}-list`}>
        <h3 id={`${groupId}-list`} className="t-card">
          In order of what blocks the work first
        </h3>
        <p className="muted mb-3 text-sm">
          Scope, then deadline, then content, then other decisions, then style. At most eight.
        </p>
        <m.ol
          className="flex flex-col gap-3"
          variants={staggerList}
          initial="hidden"
          animate="show"
          data-testid="question-list"
        >
          {questions.map((question, index) => (
            <m.li key={question.id} variants={riseIn} className="card-flat flex items-start gap-3">
              <span
                aria-hidden="true"
                className="grid size-8 flex-none place-items-center rounded-full bg-[var(--primary-soft)] font-display text-sm font-extrabold text-[var(--primary-ink)]"
              >
                {index + 1}
              </span>
              <p className="min-w-0 flex-1 pt-0.5">{question.text}</p>
              <CopyButton
                text={question.text}
                label={`Copy question ${index + 1}`}
                visibleLabel="Copy"
                announce={announce}
              />
            </m.li>
          ))}
        </m.ol>
      </section>

      <section aria-labelledby={`${groupId}-message`} className="card-flat">
        <h3 id={`${groupId}-message`} className="t-card">
          Message to send
        </h3>
        <p className="muted mb-3 text-sm">Edit the wording, pick a format, then copy it all.</p>
        <fieldset className="mb-3 flex flex-wrap gap-x-5 gap-y-1">
          <legend className="sr-only">Message format</legend>
          {(['plain', 'markdown'] as const).map((option) => (
            <label key={option} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name={`${groupId}-format`}
                className="check"
                checked={format === option}
                onChange={() => setFormat(option)}
              />
              {option === 'plain' ? 'Chat message (WhatsApp, SMS)' : 'Markdown (email, docs)'}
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
          <CopyButton
            label="Copy all questions"
            text={value}
            announce={announce}
            variant="primary"
          />
        </div>
      </section>
    </div>
  );
}
