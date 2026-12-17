import { handleCsrf } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export function GET(request: Request): Response {
  return handleCsrf(request, getDeps());
}
