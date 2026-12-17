import type { Metadata } from 'next';
import { Workspace } from '@/ui/workspace/Workspace';

export const metadata: Metadata = {
  title: 'Workspace · BriefReady',
  description: 'Paste a client request and review what is confirmed, unclear or missing.',
};

export default function Page() {
  return <Workspace />;
}
