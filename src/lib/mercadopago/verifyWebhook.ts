/**
 * Mercado Pago webhook signature verification for Project Tapatío Cloud.
 *
 * Implements the HMAC-SHA256 verification algorithm documented at:
 * https://www.mercadopago.com.mx/developers/en/docs/your-integrations/notifications/webhooks
 *
 * The signed manifest is composed of three fields joined by semicolons:
 *   `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`
 *
 * Security properties enforced:
 *  - Signature mismatch → rejected (tampered payload or wrong secret)
 *  - Missing `ts` or `v1` parts in x-signature header → rejected
 *  - Timestamp older than 5 minutes → rejected (replay attack protection)
 */

import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Verifies the authenticity of a Mercado Pago webhook notification.
 *
 * @param payload     - The raw (unparsed) request body string. Must be read
 *                      before any JSON parsing to avoid normalisation issues.
 * @param xSignature  - Value of the `x-signature` header, e.g.
 *                      `"ts=1698265521123,v1=abc123..."`.
 * @param xRequestId  - Value of the `x-request-id` header supplied by
 *                      Mercado Pago with every delivery attempt.
 * @param secret      - The HMAC secret configured in the Mercado Pago
 *                      developer dashboard (stored as `MP_WEBHOOK_SECRET`).
 * @returns `true` when the computed HMAC matches the supplied `v1` value and
 *          the timestamp is within the acceptable 5-minute window.
 *          `false` for any invalid input, signature mismatch, or replay.
 */
export function verifyMercadoPagoWebhook(
  payload: string,
  xSignature: string,
  xRequestId: string,
  secret: string,
): boolean {
  // ---------------------------------------------------------------------------
  // Step 1 — Extract `ts` and `v1` from the x-signature header
  // Format: "ts=<unix_ms>,v1=<hex_hmac>"
  // ---------------------------------------------------------------------------
  const parts = xSignature.split(',');
  const ts = parts.find((p) => p.startsWith('ts='))?.split('=')[1] ?? '';
  const v1 = parts.find((p) => p.startsWith('v1='))?.split('=')[1] ?? '';

  if (!ts || !v1) {
    return false;
  }

  // ---------------------------------------------------------------------------
  // Step 2 — Replay attack protection
  // Reject notifications whose timestamp is more than 5 minutes old.
  // ---------------------------------------------------------------------------
  const tsDiff = Math.abs(Date.now() - parseInt(ts, 10));
  if (tsDiff > 5 * 60 * 1000) {
    return false;
  }

  // ---------------------------------------------------------------------------
  // Step 3 — Extract data.id from the raw payload
  // We parse the minimum necessary rather than trusting a pre-parsed object
  // so the manifest is built from exactly what was signed.
  // ---------------------------------------------------------------------------
  let dataId: string;
  try {
    dataId = (JSON.parse(payload) as { data?: { id?: string } }).data?.id ?? '';
  } catch {
    return false;
  }

  // ---------------------------------------------------------------------------
  // Step 4 — Build the signed manifest and compute HMAC-SHA256
  // ---------------------------------------------------------------------------
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
  const computed = createHmac('sha256', secret).update(manifest).digest('hex');

  // ---------------------------------------------------------------------------
  // Step 5 — Constant-time comparison to prevent timing-based side channels
  // timingSafeEqual requires equal-length Buffers; mismatched lengths return
  // false immediately without revealing the correct length via timing.
  // ---------------------------------------------------------------------------
  const computedBuf = Buffer.from(computed, 'hex');
  const expectedBuf = Buffer.from(v1, 'hex');

  if (computedBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(computedBuf, expectedBuf);
}
