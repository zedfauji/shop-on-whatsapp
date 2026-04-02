/**
 * Unit tests for the Wasender WhatsApp dispatch module.
 *
 * Covers:
 *  - Template rendering (all 6 templates)
 *  - `interpolateTemplate` variable substitution
 *  - `sendMessage` happy path
 *  - `sendMessage` 429 retry logic
 *  - `sendMessage` non-2xx error throwing
 *  - `sendMessage` network / env error propagation
 *
 * Run with:
 *   deno test --allow-env src/tests/unit/wasender.test.ts
 *
 * Or (if project uses Vitest for the browser-side code):
 *   vitest run src/tests/unit/wasender.test.ts
 */

import { assertEquals, assertRejects, assertStringIncludes } from 'https://deno.land/std@0.220.0/assert/mod.ts';
import { TEMPLATES, interpolateTemplate } from '../../lib/wasender/templates.ts';
import type { WhatsAppTemplateId } from '../../lib/wasender/types.ts';

// =============================================================================
// Helpers
// =============================================================================

/** Minimal variables needed for each template to render without unreplaced slots. */
const TEMPLATE_FIXTURES: Record<WhatsAppTemplateId, Record<string, string>> = {
  order_received: {
    order_id: '1042',
    items_summary: '1x Torta Ahogada, 2x Agua Mineral',
    total_mxn: '250.00',
  },
  payment_pending_spei: {
    customer_name: 'María López',
    order_id: '1042',
    clabe: '646180157000000004',
    amount_mxn: '250.00',
  },
  payment_pending_oxxo: {
    customer_name: 'María López',
    order_id: '1042',
    oxxo_reference: '93400000000000001',
    amount_mxn: '250.00',
    expiry_date: '26/03/2026',
  },
  order_confirmed: {
    customer_name: 'María López',
    order_id: '1042',
    eta_minutes: '25',
  },
  order_ready: {
    customer_name: 'María López',
    location_name: 'Tapatío Centro',
  },
  payment_rejected: {
    customer_name: 'María López',
    order_id: '1042',
  },
};

// =============================================================================
// Templates — existence
// =============================================================================

Deno.test('TEMPLATES: all 6 template keys are defined', () => {
  const expectedKeys: WhatsAppTemplateId[] = [
    'order_received',
    'payment_pending_spei',
    'payment_pending_oxxo',
    'order_confirmed',
    'order_ready',
    'payment_rejected',
  ];

  for (const key of expectedKeys) {
    const value = TEMPLATES[key];
    assertEquals(typeof value, 'string', `Template "${key}" must be a string`);
    assertEquals(value.length > 0, true, `Template "${key}" must not be empty`);
  }
});

// =============================================================================
// interpolateTemplate — substitution correctness
// =============================================================================

Deno.test('interpolateTemplate: order_received renders correctly', () => {
  const result = interpolateTemplate('order_received', TEMPLATE_FIXTURES.order_received);
  assertStringIncludes(result, '1042');
  assertStringIncludes(result, '1x Torta Ahogada, 2x Agua Mineral');
  assertStringIncludes(result, '250.00');
  assertEquals(result.includes('{{'), false, 'No unreplaced placeholders should remain');
});

Deno.test('interpolateTemplate: payment_pending_spei renders correctly', () => {
  const result = interpolateTemplate('payment_pending_spei', TEMPLATE_FIXTURES.payment_pending_spei);
  assertStringIncludes(result, 'María López');
  assertStringIncludes(result, '1042');
  assertStringIncludes(result, '646180157000000004');
  assertStringIncludes(result, 'STP');
  assertEquals(result.includes('{{'), false);
});

Deno.test('interpolateTemplate: payment_pending_oxxo renders correctly', () => {
  const result = interpolateTemplate('payment_pending_oxxo', TEMPLATE_FIXTURES.payment_pending_oxxo);
  assertStringIncludes(result, 'María López');
  assertStringIncludes(result, '93400000000000001');
  assertStringIncludes(result, '26/03/2026');
  assertEquals(result.includes('{{'), false);
});

Deno.test('interpolateTemplate: order_confirmed renders correctly', () => {
  const result = interpolateTemplate('order_confirmed', TEMPLATE_FIXTURES.order_confirmed);
  assertStringIncludes(result, 'María López');
  assertStringIncludes(result, '1042');
  assertStringIncludes(result, '25');
  assertEquals(result.includes('{{'), false);
});

Deno.test('interpolateTemplate: order_ready renders correctly', () => {
  const result = interpolateTemplate('order_ready', TEMPLATE_FIXTURES.order_ready);
  assertStringIncludes(result, 'María López');
  assertStringIncludes(result, 'Tapatío Centro');
  assertEquals(result.includes('{{'), false);
});

Deno.test('interpolateTemplate: payment_rejected renders correctly', () => {
  const result = interpolateTemplate('payment_rejected', TEMPLATE_FIXTURES.payment_rejected);
  assertStringIncludes(result, 'María López');
  assertStringIncludes(result, '1042');
  assertEquals(result.includes('{{'), false);
});

Deno.test('interpolateTemplate: replaces all occurrences of the same placeholder', () => {
  // Inject a duplicate placeholder into variables to verify replaceAll behaviour.
  const result = interpolateTemplate('order_received', {
    order_id: 'X',
    items_summary: 'order_id={{order_id}}',
    total_mxn: '0',
  });
  // The nested {{order_id}} inside items_summary is passed as a literal string,
  // so after first pass it should also be replaced.
  assertStringIncludes(result, 'order_id=X');
});

Deno.test('interpolateTemplate: leaves unknown placeholders intact', () => {
  // Pass fewer variables than the template expects.
  const result = interpolateTemplate('order_received', {
    order_id: '999',
    // items_summary and total_mxn deliberately omitted
    total_mxn: '0',
  });
  assertStringIncludes(result, '{{items_summary}}');
});

// =============================================================================
// sendMessage — via fetch stub
// =============================================================================

/** Creates a minimal `SendWhatsAppRequest` for test use. */
function makeSendPayload(overrides: Partial<{
  template: WhatsAppTemplateId;
  to: string;
  sessionApiKey: string;
  variables: Record<string, string>;
  tenant_id: string;
  order_id: string;
}> = {}) {
  return {
    template: 'order_ready' as WhatsAppTemplateId,
    to: '+521234567890',
    sessionApiKey: 'sess-key-abc',
    variables: { customer_name: 'Test', location_name: 'Test Location' },
    tenant_id: '00000000-0000-0000-0000-000000000001',
    ...overrides,
  };
}

/**
 * Stubs `globalThis.fetch` for the duration of `fn`, then restores it.
 * The stub returns the provided response the first time it is called.
 * If `secondResponse` is supplied it is returned on the second call (for 429 tests).
 */
async function withFetchStub(
  firstResponse: Response,
  fn: () => Promise<void>,
  secondResponse?: Response,
): Promise<{ callCount: number; capturedRequests: Request[] }> {
  const originalFetch = globalThis.fetch;
  const capturedRequests: Request[] = [];
  let callCount = 0;

  globalThis.fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    callCount += 1;
    capturedRequests.push(new Request(input, init));
    return callCount === 1 ? firstResponse : (secondResponse ?? firstResponse);
  };

  try {
    // Set required env vars for the test.
    Deno.env.set('WASENDER_API_KEY', 'test-wasender-key');
    await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }

  return { callCount, capturedRequests };
}

Deno.test('sendMessage: happy path returns WasenderApiResponse', async () => {
  const { sendMessage } = await import('../../lib/wasender/client.ts');
  const mockResponse = new Response(
    JSON.stringify({ success: true, message_id: 'msg-001', timestamp: 1_700_000_000 }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );

  const { callCount, capturedRequests } = await withFetchStub(mockResponse, async () => {
    const result = await sendMessage(makeSendPayload());
    assertEquals(result.success, true);
    assertEquals(result.message_id, 'msg-001');
    assertEquals(result.timestamp, 1_700_000_000);
  });

  assertEquals(callCount, 1);
  const req = capturedRequests[0];
  assertEquals(req.headers.get('Authorization'), 'Bearer test-wasender-key');
  assertEquals(req.headers.get('Content-Type'), 'application/json');
});

Deno.test('sendMessage: 429 triggers exactly one retry', async () => {
  const { sendMessage } = await import('../../lib/wasender/client.ts');

  const rateLimitResponse = new Response(
    JSON.stringify({ success: false, error: 'rate limited' }),
    { status: 429 },
  );
  const successResponse = new Response(
    JSON.stringify({ success: true, message_id: 'msg-002' }),
    { status: 200 },
  );

  const { callCount } = await withFetchStub(rateLimitResponse, async () => {
    const result = await sendMessage(makeSendPayload());
    assertEquals(result.success, true);
    assertEquals(result.message_id, 'msg-002');
  }, successResponse);

  assertEquals(callCount, 2, 'fetch should be called exactly twice (original + retry)');
});

Deno.test('sendMessage: non-2xx non-429 throws with http status in message', async () => {
  const { sendMessage } = await import('../../lib/wasender/client.ts');

  const serverError = new Response(
    JSON.stringify({ success: false, error: 'Invalid session' }),
    { status: 403 },
  );

  await withFetchStub(serverError, async () => {
    await assertRejects(
      () => sendMessage(makeSendPayload()),
      Error,
      '403',
    );
  });
});

Deno.test('sendMessage: missing WASENDER_API_KEY throws immediately', async () => {
  const { sendMessage } = await import('../../lib/wasender/client.ts');

  // Remove the env var.
  const existing = Deno.env.get('WASENDER_API_KEY');
  Deno.env.delete('WASENDER_API_KEY');

  try {
    await assertRejects(
      () => sendMessage(makeSendPayload()),
      Error,
      'WASENDER_API_KEY',
    );
  } finally {
    if (existing) {
      Deno.env.set('WASENDER_API_KEY', existing);
    }
  }
});

Deno.test('sendMessage: payload includes correct session, to, and interpolated text', async () => {
  const { sendMessage } = await import('../../lib/wasender/client.ts');

  const successResponse = new Response(
    JSON.stringify({ success: true, message_id: 'msg-003' }),
    { status: 200 },
  );

  const payload = makeSendPayload({
    template: 'order_ready',
    to: '+521111111111',
    sessionApiKey: 'my-session-key',
    variables: { customer_name: 'Carlos', location_name: 'Sucursal Norte' },
  });

  const { capturedRequests } = await withFetchStub(successResponse, async () => {
    await sendMessage(payload);
  });

  const body = await capturedRequests[0].json() as { session: string; to: string; text: string };
  assertEquals(body.session, 'my-session-key');
  assertEquals(body.to, '+521111111111');
  assertStringIncludes(body.text, 'Carlos');
  assertStringIncludes(body.text, 'Sucursal Norte');
});
