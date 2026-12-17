/** Reads the double-submit CSRF cookie, or fetches a fresh one from GET /api/auth/csrf. */
function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    if (name === '__Host-briefready_csrf' || name === 'briefready_csrf') {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return part.slice(eq + 1).trim();
      }
    }
  }
  return null;
}

export async function getCsrfToken(forceRefresh = false): Promise<string> {
  const existing = forceRefresh ? null : readCsrfCookie();
  if (existing) return existing;
  const response = await fetch('/api/auth/csrf', { method: 'GET', cache: 'no-store' });
  if (!response.ok) return '';
  const data = (await response.json()) as { csrfToken?: string };
  return typeof data.csrfToken === 'string' ? data.csrfToken : '';
}
