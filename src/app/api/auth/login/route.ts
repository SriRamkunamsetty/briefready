import { handleLogin } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export function POST(request: Request): Promise<Response> {
  return handleLogin(request, getDeps());
}
