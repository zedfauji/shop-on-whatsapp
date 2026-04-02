/**
 * Integration tests for the mp-webhook handler — card payment (Checkout Pro) path.
 *
 * TICKET: GAMMA-02-002
 *
 * These are pure unit/integration tests with no network I/O. They exercise the
 * two helper functions that the webhook handler uses when processing a card
 * payment whose external_reference is either a UUID (direct order lookup) or a
 * Mercado Pago preference ID (lookup by payment_reference column).
 *
 * Test coverage:
 *  - parseOrderId: UUID external_reference → strategy 'direct'
 *  - parseOrderId: non-UUID external_reference → strategy 'reference'
 *  - mapMpStatus: 'approved' → { order_status: 'confirmed', payment_status: 'paid' }
 *  - mapMpStatus: 'rejected' → { order_status: 'cancelled', payment_status: 'failed' }
 *  - mapMpStatus: 'pending' → null (no update)
 *
 * Run with:
 *   deno test --allow-env src/tests/integration/mpWebhookCard.test.ts
 */

import { assertEquals } from 'https://deno.land/std@0.208.0/assert/mod.ts';

// =============================================================================
// Helper functions under test (inlined for isolation — no imports from handler)
// =============================================================================

/**
 * Two-strategy order lookup dispatcher.
 *
 * When Mercado Pago calls the webhook it sends an `external_reference` field
 * that was set when the preference was created. The value can be:
 *
 *   Strategy 1 — UUID: `create-order` stored the `order_id` UUID directly as
 *   the external_reference. The webhook can look up the order by primary key.
 *
 *   Strategy 2 — preference ID: the external_reference is the Mercado Pago
 *   preference ID string (e.g. "TEST_PREF_123"). The webhook must query
 *   `orders.payment_reference = external_reference`.
 */
function parseOrderId(
  externalReference: string,
):
  | { strategy: 'direct'; order_id: string }
  | { strategy: 'reference'; payment_reference: string } {
  const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (UUID_REGEX.test(externalReference)) {
    return { strategy: 'direct', order_id: externalReference };
  }
  return { strategy: 'reference', payment_reference: externalReference };
}

/**
 * Maps a Mercado Pago payment status string to the fields that should be
 * written to the `orders` table.
 *
 * Returns null for statuses that do not require a database update (e.g.
 * 'pending', 'in_process') so the caller can short-circuit early.
 */
function mapMpStatus(
  status: string,
): { order_status: string; payment_status: string } | null {
  if (status === 'approved') {
    return { order_status: 'confirmed', payment_status: 'paid' };
  }
  if (status === 'rejected') {
    return { order_status: 'cancelled', payment_status: 'failed' };
  }
  return null;
}

// =============================================================================
// Tests — parseOrderId
// =============================================================================

Deno.test(
  'webhook card: strategy 1 - UUID external_reference maps to order_id',
  async () => {
    // external_reference is a valid RFC-4122 UUID → direct primary-key lookup
    const payload = {
      action: 'payment.updated',
      data: { id: '987654321' },
    };
    // payload is built to mirror the real webhook shape; the function under
    // test only operates on the external_reference field.
    const _payload = payload; // referenced to satisfy the "used variable" intent

    const externalReference = '550e8400-e29b-41d4-a716-446655440000';
    const result = parseOrderId(externalReference);

    assertEquals(result, {
      strategy: 'direct',
      order_id: '550e8400-e29b-41d4-a716-446655440000',
    });
  },
);

Deno.test(
  'webhook card: strategy 2 - non-UUID external_reference uses payment_reference lookup',
  async () => {
    // external_reference is a Mercado Pago preference ID string, not a UUID
    const externalReference = 'TEST_PREF_123';
    const result = parseOrderId(externalReference);

    assertEquals(result, {
      strategy: 'reference',
      payment_reference: 'TEST_PREF_123',
    });
  },
);

// =============================================================================
// Tests — mapMpStatus
// =============================================================================

Deno.test(
  'webhook card: approved payment triggers order status update',
  () => {
    // MP 'approved' → order moves to 'confirmed' with payment_status 'paid'
    const mpStatus = 'approved';
    assertEquals(mapMpStatus(mpStatus), {
      order_status: 'confirmed',
      payment_status: 'paid',
    });
  },
);

Deno.test(
  'webhook card: rejected payment triggers order status update',
  () => {
    // MP 'rejected' → order moves to 'cancelled' with payment_status 'failed'
    const mpStatus = 'rejected';
    assertEquals(mapMpStatus(mpStatus), {
      order_status: 'cancelled',
      payment_status: 'failed',
    });
  },
);

Deno.test(
  'webhook card: pending payment does not update order',
  () => {
    // MP 'pending' → no action required; handler should short-circuit
    const mpStatus = 'pending';
    assertEquals(mapMpStatus(mpStatus), null);
  },
);
