import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getServerSession } from '@/server/session';
import { Workspace } from '@/ui/workspace/Workspace';

export const metadata: Metadata = {
  title: 'Workspace · BriefReady',
  description: 'Paste a client request and review what is confirmed, unclear or missing.',
};

export default async function Page() {
  const session = await getServerSession();
  if (!session) redirect('/login?next=/workspace');
  return <Workspace user={{ maskedEmail: session.maskedEmail }} />;
}
