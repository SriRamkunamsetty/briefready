import { getServerSession } from '@/server/session';
import { Landing } from '@/ui/landing/Landing';

export default async function Page() {
  const session = await getServerSession();
  return <Landing user={session ? { maskedEmail: session.maskedEmail } : null} />;
}
