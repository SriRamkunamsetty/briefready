import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { maskEmail } from '@/domain/redact';
import { getDeps } from '@/server/runtime';
import { getServerSession } from '@/server/session';
import { LoginForm } from '@/ui/auth/LoginForm';

export const metadata: Metadata = {
  title: 'Sign in · BriefReady',
  description: 'Sign in to access the BriefReady workspace.',
};

interface Props {
  searchParams: Promise<{ next?: string }>;
}

export default async function Page({ searchParams }: Props) {
  const session = await getServerSession();
  if (session) redirect('/workspace');

  const params = await searchParams;
  const nextPath = typeof params.next === 'string' ? params.next : '/workspace';
  const { auth } = getDeps();
  const demoAvailable =
    auth.sessionSecret !== null && auth.demoEmail !== null && auth.demoLoginEnabled;
  const maskedDemoEmail = auth.demoEmail ? maskEmail(auth.demoEmail) : null;

  return (
    <LoginForm
      nextPath={nextPath}
      demoAvailable={demoAvailable}
      maskedDemoEmail={maskedDemoEmail}
    />
  );
}
