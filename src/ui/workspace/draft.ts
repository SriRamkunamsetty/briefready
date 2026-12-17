/**
 * Optional draft saving. Off by default; when the person switches it on, the request text is
 * kept in this browser's localStorage only (never sent anywhere) and removed when they switch
 * it off. Every call is guarded, because storage can be blocked or full.
 */
const KEY = 'briefready.draft.v1';

export function loadDraft(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    return typeof (parsed as { text?: unknown })?.text === 'string'
      ? (parsed as { text: string }).text
      : null;
  } catch {
    return null;
  }
}

export function saveDraft(text: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ text }));
  } catch {
    // Storage unavailable: the draft simply is not kept.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}
