import { handleHealth } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export function GET(request: Request): Response {
  return handleHealth(request, getDeps());
}
