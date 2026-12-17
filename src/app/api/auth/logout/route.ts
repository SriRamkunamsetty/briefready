import { handleLogout } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export function POST(request: Request): Response {
  return handleLogout(request, getDeps());
}
