import { handleAnalyze } from '@/server/handlers';
import { getDeps } from '@/server/runtime';

export const maxDuration = 30;

export function POST(request: Request): Promise<Response> {
  return handleAnalyze(request, getDeps());
}
