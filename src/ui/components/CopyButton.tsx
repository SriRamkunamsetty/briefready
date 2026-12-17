'use client';

import { AnimatePresence, m } from 'motion/react';
import { Check, Copy, TriangleAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { copyText } from './clipboard';

interface Props {
  text: string;
  label: string;
  /** Spoken to screen reader users through the page's live region. */
  announce: (message: string) => void;
  disabled?: boolean;
  /** Visible text override, when the accessible label is longer than the button should be. */
  visibleLabel?: string;
  variant?: 'default' | 'primary';
}

export function CopyButton({
  text,
  label,
  announce,
  disabled = false,
  visibleLabel,
  variant = 'default',
}: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function onClick() {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    announce(
      ok
        ? `${label}: copied to clipboard.`
        : `${label}: could not copy. Select the text and copy it manually.`,
    );
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState('idle'), 2500);
  }

  const shown =
    state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : (visibleLabel ?? label);
  return (
    <button
      type="button"
      className={`btn btn-small ${variant === 'primary' ? 'btn-primary' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={state === 'idle' && visibleLabel !== undefined ? label : undefined}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span
          key={state}
          className="inline-flex items-center gap-2"
          initial={{ opacity: 0, y: 6, scale: 0.92 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.16 }}
        >
          {state === 'copied' ? (
            <Check size={16} aria-hidden="true" />
          ) : state === 'failed' ? (
            <TriangleAlert size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          {shown}
        </m.span>
      </AnimatePresence>
    </button>
  );
}
