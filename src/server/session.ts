import { cookies } from 'next/headers';
import { verifySessionToken, type Session } from './auth';
import { getDeps } from './runtime';

/** Reads and verifies the session cookie for Server Components. Returns null when unauthenticated. */
export async function getServerSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  const token =
    cookieStore.get('__Host-briefready_session')?.value ??
    cookieStore.get('briefready_session')?.value;
  const deps = getDeps();
  return verifySessionToken(token, deps.auth.sessionSecret, deps.revoked.map());
}
