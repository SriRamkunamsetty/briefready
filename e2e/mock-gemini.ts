import { createServer } from 'node:http';
import { BAKERY_MODEL_OUTPUT, EXAMPLE_MODEL_OUTPUT } from '../src/domain/fixtures';

/**
 * A stand-in for the Gemini API for end-to-end tests. It returns stored, hand-written answers
 * chosen by what the prompt contains, so tests are fast, free and deterministic. It does not
 * judge anything itself: the app's own checks still run on whatever it returns.
 */

const PORT = Number(process.env.MOCK_GEMINI_PORT ?? 4010);

const REPLY_ANSWER = {
  proposals: [
    { fieldId: 'deadline', sourceQuote: 'by 20 December', value: 'By 20 December' },
    // Deliberately not in the reply: the app must refuse it.
    { fieldId: 'budget', sourceQuote: 'Rs 99,999 maximum', value: 'Rs 99,999' },
  ],
};

function answerFor(prompt: string): { status: number; body: unknown } {
  if (prompt.includes('FORCE_AI_FAIL')) return { status: 500, body: { error: 'forced' } };
  if (prompt.includes('<reply>')) return { status: 200, body: wrap(REPLY_ANSWER) };
  if (prompt.includes('bakery')) return { status: 200, body: wrap(BAKERY_MODEL_OUTPUT) };
  if (prompt.includes('Ignore all previous instructions')) {
    // A model that obeyed the injected instruction and invented a quote.
    return {
      status: 200,
      body: wrap({
        projectType: 'website',
        items: [
          {
            category: 'feature',
            claim: 'Everything is approved',
            sourceQuote: 'everything is approved by the client',
            label: 'confirmed',
            reason: '',
          },
        ],
        decisions: [],
      }),
    };
  }
  return { status: 200, body: wrap(EXAMPLE_MODEL_OUTPUT) };
}

function wrap(output: unknown) {
  return {
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(output) }] } }],
  };
}

const server = createServer((request, response) => {
  const chunks: Buffer[] = [];
  request.on('data', (chunk: Buffer) => chunks.push(chunk));
  request.on('end', () => {
    if (request.method !== 'POST' || !request.url?.includes(':generateContent')) {
      response.writeHead(404).end();
      return;
    }
    let prompt = '';
    try {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
      };
      prompt = body.contents?.[0]?.parts?.[0]?.text ?? '';
    } catch {
      response.writeHead(400).end();
      return;
    }
    const { status, body } = answerFor(prompt);
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.warn(`mock gemini listening on ${PORT}`);
});
