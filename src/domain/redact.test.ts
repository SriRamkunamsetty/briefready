import { describe, expect, it } from 'vitest';
import { buildAnalysis } from './analysis';
import { EXAMPLE_MODEL_OUTPUT } from './fixtures';
import { buildProposals, ruleProposals } from './reply';
import { createShield, describeFound, findSensitive, maskEmail } from './redact';

function kinds(text: string): string[] {
  return findSensitive(text).map((hit) => `${hit.kind}:${text.slice(hit.start, hit.end)}`);
}

describe('findSensitive', () => {
  it.each([
    ['mail me at asha.rao+work@example.co.in please', ['email:asha.rao+work@example.co.in']],
    ['pay to asha@oksbi or 9876543210@ybl', ['upi:asha@oksbi', 'upi:9876543210@ybl']],
    ['call 98765 43210', ['phone:98765 43210']],
    ['call 9876543210', ['phone:9876543210']],
    ['call +91 98765 43210 now', ['phone:+91 98765 43210']],
    ['call +44 20 7946 0958', ['phone:+44 20 7946 0958']],
    ['call (415) 555-2671', ['phone:(415) 555-2671']],
    ['call 415-555-2671', ['phone:415-555-2671']],
    ['landline 08012345678', ['phone:08012345678']],
    ['card 4111 1111 1111 1111 ok', ['card:4111 1111 1111 1111']],
    ['mistyped 4111 1111 1111 1112 too', ['card:4111 1111 1111 1112']],
    ['aadhaar 2345 6789 0123', ['id:2345 6789 0123']],
    ['PAN ABCDE1234F here', ['id:ABCDE1234F']],
    ['GSTIN 22AAAAA0000A1Z5 here', ['id:22AAAAA0000A1Z5']],
    ['key sk-abcdefghijklmnopqrstuvwx1234', ['secret:sk-abcdefghijklmnopqrstuvwx1234']],
    ['AKIAABCDEFGHIJKLMNOP leaked', ['secret:AKIAABCDEFGHIJKLMNOP']],
    ['the password: hunter2hunter', ['secret:hunter2hunter']],
    ['api key is abc123def456', ['secret:abc123def456']],
  ])('masks %j', (text, expected) => {
    expect(kinds(text)).toEqual(expected);
  });

  it.each([
    'Budget is Rs 20,000 or 20-25k, maybe 1,00,000.',
    'Pay Rs 9876543210 in total',
    'About 9876543210 rupees',
    'We need it by 20 December 2026 (2026-12-17).',
    'Three pages and 12 products, 5 rounds of revisions',
    'Something like zomato.com or https://swiggy.com/menu',
    'Version 1.2.3 of the 24x7 support',
    'Call me, not @ anyone',
  ])('leaves requirements alone: %j', (text) => {
    expect(kinds(text)).toEqual([]);
  });

  it('prefers the more specific pattern when two match the same characters', () => {
    expect(kinds('write to a@b.com')).toEqual(['email:a@b.com']);
  });
});

describe('createShield', () => {
  const REQUEST =
    'Hi, I am Asha (asha@example.com, 98765 43210). Need a simple website quickly. ' +
    'Budget Rs 20,000. Call 98765 43210 or mail asha@example.com. Content by 20 December.';

  it('uses one token per distinct value and restores the original text exactly', () => {
    const shield = createShield();
    const result = shield.mask(REQUEST);
    expect(result.masked).toContain('[EMAIL_1]');
    expect(result.masked).toContain('[PHONE_1]');
    expect(result.masked).not.toContain('asha@example.com');
    expect(result.masked).not.toContain('98765');
    expect(result.masked).toContain('Rs 20,000');
    expect(result.found).toEqual([
      { token: '[EMAIL_1]', kind: 'email', original: 'asha@example.com', count: 2 },
      { token: '[PHONE_1]', kind: 'phone', original: '98765 43210', count: 2 },
    ]);
    expect(shield.restoreText(result.masked)).toBe(REQUEST);
  });

  it('shares tokens between a request and a reply masked by the same shield', () => {
    const shield = createShield();
    const first = shield.mask('mail asha@example.com');
    const second = shield.mask('Reply from asha@example.com and bo@example.com');
    expect(first.masked).toBe('mail [EMAIL_1]');
    expect(second.masked).toBe('Reply from [EMAIL_1] and [EMAIL_2]');
  });

  it('does not collide with token-shaped text already in the request', () => {
    const shield = createShield();
    const result = shield.mask('The form shows [EMAIL_1] as a placeholder. Write to a@b.com');
    expect(result.masked).toBe('The form shows [EMAIL_1] as a placeholder. Write to [EMAIL_2]');
    expect(shield.restoreText(result.masked)).toBe(
      'The form shows [EMAIL_1] as a placeholder. Write to a@b.com',
    );
  });

  it('maps offsets back, snapping to the whole detail when an offset falls inside a token', () => {
    const shield = createShield();
    const text = 'Mail a@b.com now';
    const result = shield.mask(text);
    const tokenStart = result.masked.indexOf('[EMAIL_1]');
    expect(result.toOriginal(tokenStart, 'start')).toBe(5);
    expect(result.toOriginal(tokenStart + 9, 'end')).toBe(12);
    expect(result.toOriginal(tokenStart + 3, 'start')).toBe(5);
    expect(result.toOriginal(tokenStart + 3, 'end')).toBe(12);
    expect(result.toOriginal(result.masked.length, 'end')).toBe(text.length);
    expect(result.toOriginal(0, 'start')).toBe(0);
  });

  it('leaves unknown tokens alone when restoring', () => {
    expect(createShield().restoreText('see [EMAIL_9]')).toBe('see [EMAIL_9]');
  });

  it('returns the text unchanged when nothing is sensitive', () => {
    const result = createShield().mask('Build a modern website quickly');
    expect(result.masked).toBe('Build a modern website quickly');
    expect(result.found).toEqual([]);
  });

  it('restores an analysis so that it equals the analysis of the original text', () => {
    for (const model of [null, EXAMPLE_MODEL_OUTPUT]) {
      const shield = createShield();
      const masked = shield.mask(REQUEST);
      const onMasked = buildAnalysis({ text: masked.masked, model });
      const restored = shield.restoreAnalysis(onMasked, masked);
      const direct = buildAnalysis({ text: REQUEST, model });
      expect(restored.text).toBe(REQUEST);
      expect(restored.hits).toEqual(direct.hits);
      expect(restored.counts).toEqual(direct.counts);
      expect(restored.items.map((item) => [item.id, item.status, item.quote, item.spans])).toEqual(
        direct.items.map((item) => [item.id, item.status, item.quote, item.spans]),
      );
    }
  });

  it('restores a quote that contains a masked detail, with correct offsets', () => {
    const shield = createShield();
    const text = 'Our contact is asha@example.com. We need it by 20 December.';
    const masked = shield.mask(text);
    const analysis = buildAnalysis({ text: masked.masked, model: null });
    const restored = shield.restoreAnalysis(analysis, masked);
    const deadline = restored.items.find((item) => item.decisionId === 'deadline');
    expect(deadline?.quote).toBe('by 20 December');
    const span = deadline?.spans[0];
    expect(text.slice(span?.start, span?.end)).toBe('by 20 December');
  });

  it('restores a reply review so that proposals point into the original reply', () => {
    const shield = createShield();
    const request = shield.mask('Website for asha@example.com');
    const reply = 'Thanks, write to bo@example.com. We need it by 20 December.';
    const maskedReply = shield.mask(reply);
    const { model } = ruleProposals(maskedReply.masked, [{ id: 'deadline', label: 'Deadline' }]);
    const result = buildProposals(
      maskedReply.masked,
      [{ id: 'deadline', label: 'Deadline' }],
      model,
      request.masked,
    );
    const restored = shield.restoreReply({ ...result, notices: [] }, maskedReply);
    expect(restored.reply).toBe(reply);
    const proposal = restored.proposals[0];
    expect(reply.slice(proposal.spans[0].start, proposal.spans[0].end)).toBe(proposal.quote);
  });
});

describe('describeFound', () => {
  it('writes a short plain-language summary', () => {
    expect(describeFound([])).toBe('');
    const shield = createShield();
    const one = shield.mask('a@b.com').found;
    expect(describeFound(one)).toBe('1 email address');
    const many = shield.mask('a@b.com c@d.com 98765 43210 and PAN ABCDE1234F').found;
    expect(describeFound(many)).toBe('2 email addresses, 1 phone number and 1 ID number');
  });
});

describe('maskEmail', () => {
  it('masks the local part for safe UI display', () => {
    expect(maskEmail('mohansriramkunamsetty@gmail.com')).toBe('mo***@gmail.com');
    expect(maskEmail('a@b.com')).toBe('a***@b.com');
    expect(maskEmail('not-an-email')).toBe('***');
  });
});
