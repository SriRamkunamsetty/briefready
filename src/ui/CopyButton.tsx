'use client';

import { useState } from 'react';
import { copyText } from './clipboard';

interface Props {
  text: string;
  label: string;
  /** Spoken to screen reader users through the page's live region. */
  announce: (message: string) => void;
  disabled?: boolean;
}

export function CopyButton({ text, label, announce, disabled = false }: Props) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  async function onClick() {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    announce(
      ok
        ? `${label}: copied to clipboard.`
        : `${label}: could not copy. Select the text and copy it manually.`,
    );
    window.setTimeout(() => setState('idle'), 2500);
  }

  return (
    <button type="button" className="btn btn-small" onClick={onClick} disabled={disabled}>
      {state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : label}
    </button>
  );
}
