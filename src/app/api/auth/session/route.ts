import { handleSession } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export function GET(request: Request): Response {
  return handleSession(request, getDeps());
}
