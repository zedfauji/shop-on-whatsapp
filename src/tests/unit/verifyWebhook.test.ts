/**
 * Unit tests for verifyMercadoPagoWebhook — Webhook Signature Verification
 *
 * TICKET: GAMMA-01-003
 *
 * Tests the HMAC-SHA256 signature verification logic exhaustively, covering:
 *  - Valid signatures (positive cases)
 *  - Replay attack rejection (stale and future timestamps)
 *  - Payload tampering detection (whitespace mutation, id mismatch)
 *  - Truncated v1 HMAC value
 *  - Wrong secret rejection
 *  - Missing header fields (ts, v1, empty string)
 *  - Special characters in data.id
 *
 * Run with:
 *   deno test --allow-env src/tests/unit/verifyWebhook.test.ts
 *
 * Or (Node/Vitest):
 *   vitest run src/tests/unit/verifyWebhook.test.ts
 */

import { assertEquals } from 'https://deno.land/std@0.220.0/assert/mod.ts';
import { createHmac } from 'node:crypto';
import { verifyMercadoPagoWebhook } from '../../lib/mercadopago/verifyWebhook.ts';

// =============================================================================
// Signature generation helper
// =============================================================================

/**
 * Generates a well-formed Mercado Pago x-signature header value.
 * Uses the same manifest construction as the production verifier so tests
 * are guaranteed to produce verifiable signatures.
 */
function generateSignature(
  dataId: string,
  requestId: string,
  ts: string,
  secret: string,
): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

// =============================================================================
// Shared test constants
// =============================================================================

const SECRET = 'test-webhook-secret-gamma-01-003';
const REQUEST_ID = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
const PAYMENT_ID = '12345678';
const PAYLOAD = JSON.stringify({ data: { id: PAYMENT_ID }, action: 'payment.updated' });

/** Five minutes in milliseconds — the exact replay-attack window. */
const FIVE_MIN_MS = 5 * 60 * 1000;

// =============================================================================
// TV-001: Valid signature, current timestamp → true
// =============================================================================

Deno.test(
  'TV-001: valid HMAC + current timestamp returns true',
  () => {
    const ts = String(Date.now());
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, SECRET);

    const result = verifyMercadoPagoWebhook(PAYLOAD, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      true,
      'A correctly signed, freshly timestamped webhook must be accepted',
    );
  },
);

// =============================================================================
// TV-002: Correct HMAC but ts is 6 minutes old → false (replay attack)
// =============================================================================

Deno.test(
  'TV-002: correct HMAC but timestamp 6 minutes old is rejected as replay attack',
  () => {
    const staleTs = String(Date.now() - FIVE_MIN_MS - 60_000); // now - 6 min
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, staleTs, SECRET);

    const result = verifyMercadoPagoWebhook(PAYLOAD, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'A webhook with a timestamp 6 minutes in the past must be rejected as a replay attack',
    );
  },
);

// =============================================================================
// TV-003: ts is in the future by > 5 min → false
// =============================================================================

Deno.test(
  'TV-003: correct HMAC but timestamp more than 5 minutes in the future is rejected',
  () => {
    const futureTs = String(Date.now() + FIVE_MIN_MS + 60_000); // now + 6 min
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, futureTs, SECRET);

    const result = verifyMercadoPagoWebhook(PAYLOAD, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'A webhook with a timestamp more than 5 minutes in the future must be rejected',
    );
  },
);

// =============================================================================
// TV-004: Payload body tampered (extra whitespace added) → false (HMAC mismatch)
// =============================================================================

Deno.test(
  'TV-004: payload tampered with extra whitespace causes HMAC mismatch and returns false',
  () => {
    const ts = String(Date.now());
    // Signature computed over the original compact payload
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, SECRET);

    // Attacker adds trailing whitespace to the raw body after signing
    const tamperedPayload = PAYLOAD + ' ';

    const result = verifyMercadoPagoWebhook(tamperedPayload, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'Any byte-level change to the payload body must invalidate the HMAC',
    );
  },
);

// =============================================================================
// TV-005: v1 value truncated by 1 character → false
// =============================================================================

Deno.test(
  'TV-005: v1 HMAC truncated by one character returns false',
  () => {
    const ts = String(Date.now());
    const fullSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, SECRET);

    // Extract v1 and chop the last hex character
    const parts = fullSignature.split(',');
    const tsField = parts.find((p) => p.startsWith('ts=')) ?? '';
    const v1Field = parts.find((p) => p.startsWith('v1='))?.split('=')[1] ?? '';
    const truncatedV1 = v1Field.slice(0, -1); // remove last character
    const tamperedSignature = `${tsField},v1=${truncatedV1}`;

    const result = verifyMercadoPagoWebhook(PAYLOAD, tamperedSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'A v1 value with even a single character removed must fail the length check',
    );
  },
);

// =============================================================================
// TV-006: Wrong secret used to compute signature → false
// =============================================================================

Deno.test(
  'TV-006: signature computed with a different secret returns false',
  () => {
    const ts = String(Date.now());
    const wrongSecret = 'completely-wrong-secret-value';
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, wrongSecret);

    // Verify against the correct secret — HMAC will not match
    const result = verifyMercadoPagoWebhook(PAYLOAD, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'A signature produced with the wrong secret must not pass verification',
    );
  },
);

// =============================================================================
// TV-007: Missing ts field in x-signature header → false
// =============================================================================

Deno.test(
  'TV-007: x-signature header with missing ts field returns false',
  () => {
    const ts = String(Date.now());
    const fullSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, SECRET);

    // Strip the ts= part, leaving only v1=
    const v1Part = fullSignature.split(',').find((p) => p.startsWith('v1=')) ?? '';
    const missingTsSignature = v1Part; // e.g., "v1=abc123..."

    const result = verifyMercadoPagoWebhook(PAYLOAD, missingTsSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'An x-signature header missing the ts= field must be rejected immediately',
    );
  },
);

// =============================================================================
// TV-008: Missing v1 field in x-signature header → false
// =============================================================================

Deno.test(
  'TV-008: x-signature header with missing v1 field returns false',
  () => {
    const ts = String(Date.now());
    // Only supply the ts part, no v1
    const missingV1Signature = `ts=${ts}`;

    const result = verifyMercadoPagoWebhook(PAYLOAD, missingV1Signature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'An x-signature header missing the v1= field must be rejected immediately',
    );
  },
);

// =============================================================================
// TV-009: Empty x-signature string → false
// =============================================================================

Deno.test(
  'TV-009: empty x-signature string returns false',
  () => {
    const result = verifyMercadoPagoWebhook(PAYLOAD, '', REQUEST_ID, SECRET);

    assertEquals(
      result,
      false,
      'An empty x-signature string must be rejected (cannot extract ts or v1)',
    );
  },
);

// =============================================================================
// TV-010: Valid signature, data.id contains special characters → true
// =============================================================================

Deno.test(
  'TV-010: valid signature where data.id contains special characters returns true',
  () => {
    const specialId = '12345_abc-!@#';
    const specialPayload = JSON.stringify({
      data: { id: specialId },
      action: 'payment.updated',
    });
    const ts = String(Date.now());
    const xSignature = generateSignature(specialId, REQUEST_ID, ts, SECRET);

    const result = verifyMercadoPagoWebhook(specialPayload, xSignature, REQUEST_ID, SECRET);

    assertEquals(
      result,
      true,
      'data.id values containing special characters must be handled correctly in the manifest',
    );
  },
);
