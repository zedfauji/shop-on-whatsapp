# Webhook Verification Test Plan
## mp-webhook Edge Function — Mercado Pago Integration
### Project Tapatío Cloud · Sprint 1 · ALPHA-01-003

---

## Overview

The `mp-webhook` Edge Function is the critical path for confirming asynchronous payments (SPEI bank transfers and OXXO cash payments). This document describes the complete test strategy covering unit tests, integration tests, and manual verification procedures.

All tests must pass before the function is considered production-ready.

---

## Environment Setup

### Required Environment Variables

| Variable | Description | Where to obtain |
|---|---|---|
| `MP_WEBHOOK_SECRET` | HMAC-SHA256 signing secret | Mercado Pago Developer Dashboard → Webhooks |
| `MP_ACCESS_TOKEN` | Mercado Pago API access token (read scope) | Mercado Pago Developer Dashboard → Credentials |
| `SUPABASE_URL` | Supabase project URL | Supabase Dashboard → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key | Supabase Dashboard → Settings → API |

### Sandbox vs Production

- Use Mercado Pago **sandbox** credentials (`TEST-...` access tokens) for all automated tests.
- The `live_mode: false` flag in the webhook payload indicates a sandbox notification.
- Never use production credentials in automated tests.

---

## Test Helpers

### Generating a Valid Test Signature

```typescript
import { createHmac } from 'node:crypto';

function generateTestSignature(
  paymentId: string,
  requestId: string,
  secret: string,
  tsOverride?: number,
): { xSignature: string; xRequestId: string; ts: string } {
  const ts = String(tsOverride ?? Date.now());
  const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return {
    xSignature: `ts=${ts},v1=${v1}`,
    xRequestId: requestId,
    ts,
  };
}
```

### Minimal Valid Payload

```json
{
  "action": "payment.updated",
  "api_version": "v1",
  "data": { "id": "12345678" },
  "date_created": "2024-01-15T10:30:00.000-03:00",
  "id": 98765432,
  "live_mode": false,
  "type": "payment",
  "user_id": "123456789"
}
```

---

## Unit Tests

### File: `src/tests/unit/verifyWebhook.test.ts`

#### TC-VW-001: Valid signature — returns true

```
Input:
  payload     = '{"data":{"id":"12345678"}}'
  xSignature  = "ts=<current_ms>,v1=<correct_hmac>"
  xRequestId  = "test-request-id-001"
  secret      = "test-secret"

Expected: true
```

#### TC-VW-002: Tampered payload — returns false

```
Input:
  payload     = '{"data":{"id":"99999999"}}' ← different id than what was signed
  xSignature  = "ts=<current_ms>,v1=<hmac_computed_for_id_12345678>"
  xRequestId  = "test-request-id-001"
  secret      = "test-secret"

Expected: false
```

#### TC-VW-003: Wrong secret — returns false

```
Input:
  payload     = '{"data":{"id":"12345678"}}'
  xSignature  = "ts=<current_ms>,v1=<hmac_computed_with_wrong_secret>"
  xRequestId  = "test-request-id-001"
  secret      = "correct-secret"

Expected: false
```

#### TC-VW-004: Replay attack — timestamp 6 minutes ago — returns false

```
Input:
  payload     = '{"data":{"id":"12345678"}}'
  xSignature  = "ts=<now_minus_6_min>,v1=<correct_hmac_for_that_ts>"
  xRequestId  = "test-request-id-001"
  secret      = "test-secret"

Expected: false
```

#### TC-VW-005: Timestamp at the 5-minute boundary — edge case

```
Input:
  xSignature  = "ts=<now - 5*60*1000 - 1>,v1=<correct_hmac>"

Note: tsDiff = 5*60*1000 + 1 → strictly greater than the 5-min threshold

Expected: false
```

#### TC-VW-006: Missing ts field — returns false

```
Input:
  xSignature  = "v1=<some_hmac>"

Expected: false
```

#### TC-VW-007: Missing v1 field — returns false

```
Input:
  xSignature  = "ts=<current_ms>"

Expected: false
```

#### TC-VW-008: Empty x-signature — returns false

```
Input:
  xSignature  = ""

Expected: false
```

#### TC-VW-009: Malformed JSON payload — returns false

```
Input:
  payload     = "not-valid-json{{"
  xSignature  = "ts=<current_ms>,v1=<some_value>"

Expected: false
```

#### TC-VW-010: x-signature with extra fields — valid signature still passes

```
Input:
  xSignature  = "ts=<ts>,v1=<correct_hmac>,extra=ignored"

Expected: true (extra comma-separated fields are tolerated)
```

---

### File: `src/tests/unit/getPaymentDetails.test.ts`

#### TC-GPD-001: Successful fetch — returns parsed MercadoPagoPaymentDetail

```
Mock: fetch returns HTTP 200 with valid payment JSON body

Expected:
  - Returns MercadoPagoPaymentDetail object with correct fields
  - No exception thrown
  - fetch was called with URL = "https://api.mercadopago.com/v1/payments/12345678"
  - Authorization header = "Bearer <test_access_token>"
```

#### TC-GPD-002: Non-200 response — throws MercadoPagoApiError

```
Mock: fetch returns HTTP 401, body = '{"message":"Unauthorized"}'

Expected:
  - Throws MercadoPagoApiError
  - error.status === 401
  - error.paymentId === "12345678"
  - error.responseBody === '{"message":"Unauthorized"}'
  - console.error called with { context: 'getPaymentDetails', paymentId: "12345678", error }
```

#### TC-GPD-003: Network failure — throws and logs error

```
Mock: fetch throws TypeError('Failed to fetch')

Expected:
  - TypeError propagated out of getPaymentDetails
  - console.error called with { context: 'getPaymentDetails', paymentId, error }
```

#### TC-GPD-004: HTTP 404 — throws MercadoPagoApiError with status 404

```
Mock: fetch returns HTTP 404

Expected:
  - Throws MercadoPagoApiError
  - error.status === 404
```

---

## Integration Tests

### File: `src/tests/integration/mp-webhook.test.ts`

These tests use a local Supabase instance (`supabase start`) and mock external HTTP calls (Mercado Pago API and wasender-send).

#### TC-WH-001: Valid signature + approved payment → order confirmed + WhatsApp sent

```
Setup:
  1. Insert tenant row (id = test-tenant-uuid)
  2. Insert order: payment_status='pending', payment_reference='ext-ref-001', tenant_id=test-tenant-uuid
  3. Mock MP API: GET /v1/payments/12345678 → { status: 'approved', external_reference: 'ext-ref-001',
     payment_method_id: 'spei', transaction_amount: 350.00, id: 12345678, date_approved: '2024-01-15T...' }
  4. Mock wasender-send endpoint → HTTP 200 OK
  5. Generate valid x-signature for payload with data.id='12345678'

Request:
  POST /functions/v1/mp-webhook
  x-signature: <valid>
  x-request-id: <uuid>
  Body: { "action": "payment.updated", "type": "payment", "data": { "id": "12345678" }, ... }

Assertions:
  - Response: HTTP 200, body = "OK"
  - DB: orders.payment_status = 'approved'
  - DB: orders.status = 'confirmed'
  - DB: orders.payment_approved_at IS NOT NULL
  - DB: orders.updated_at > (original value)
  - Mock: wasender-send called exactly once
  - Mock: wasender-send request body contains { template: 'order_confirmed', order_id: <order_uuid> }
  - DB: billing_usage_events has 1 row with event_type='order_processed', metadata.payment_method_id='spei'
```

AC coverage: "Valid signature + approved → order status `confirmed`"
AC coverage: "Valid signature + approved → WhatsApp confirmation triggered"

#### TC-WH-002: Tampered payload (signature mismatch) → HTTP 400, order unchanged

```
Setup:
  1. Insert order with payment_status='pending'
  2. Generate valid x-signature for payload with data.id='12345678'
  3. Modify the payload body before sending: change data.id to '99999999'

Request:
  POST /functions/v1/mp-webhook
  x-signature: <signature for original payload>
  Body: <tampered payload with different data.id>

Assertions:
  - Response: HTTP 400, body = "Invalid signature"
  - DB: orders.payment_status still = 'pending' (unchanged)
  - Mock: wasender-send NOT called
  - Logs: console.error called with context 'mp-webhook'
```

AC coverage: "Tampered payload → HTTP 400, order unchanged"

#### TC-WH-003: Replay attack (timestamp > 5 minutes) → HTTP 400

```
Setup:
  - Generate x-signature with ts = Date.now() - 6 * 60 * 1000 (6 minutes ago)
  - HMAC is computed correctly for that old timestamp

Request:
  POST /functions/v1/mp-webhook
  x-signature: ts=<6_min_old>,v1=<valid_hmac>

Assertions:
  - Response: HTTP 400, body = "Invalid signature"
```

AC coverage: "Replay attack (timestamp > 5 min) → HTTP 400 rejected"

#### TC-WH-004: Duplicate webhook delivery → idempotent, no double-sends

```
Setup:
  1. Insert order already in state: payment_status='approved', status='confirmed'
  2. Mock MP API → { status: 'approved', ... }
  3. Generate valid x-signature

Request:
  POST /functions/v1/mp-webhook (same payload delivered a second time)

Assertions:
  - Response: HTTP 200, body = "OK"
  - Mock: wasender-send NOT called (already processed)
  - DB: billing_usage_events count for this order unchanged (no new row)
  - DB: orders unchanged
```

AC coverage: "Duplicate webhook delivery → idempotent, no double-sends"

#### TC-WH-005: Valid signature + rejected payment → order payment_status=rejected

```
Setup:
  1. Insert order with payment_status='pending'
  2. Mock MP API → { status: 'rejected', external_reference: 'ext-ref-001', ... }

Assertions:
  - Response: HTTP 200
  - DB: orders.payment_status = 'rejected'
  - DB: orders.status unchanged (remains 'pending', not 'confirmed')
  - Mock: wasender-send NOT called
```

#### TC-WH-006: Valid signature + cancelled payment → order payment_status=rejected

```
Setup:
  2. Mock MP API → { status: 'cancelled', ... }

Assertions:
  - Response: HTTP 200
  - DB: orders.payment_status = 'rejected'
```

#### TC-WH-007: Valid signature + pending payment → no state change

```
Setup:
  1. Insert order with payment_status='pending'
  2. Mock MP API → { status: 'pending', ... }

Assertions:
  - Response: HTTP 200
  - DB: orders.payment_status still = 'pending'
  - Mock: wasender-send NOT called
  - DB: No billing_usage_events inserted
```

#### TC-WH-008: Non-payment event type → silently acknowledged

```
Request:
  Body: { "action": "payment.updated", "type": "merchant_order", ... }
  x-signature: <valid>

Assertions:
  - Response: HTTP 200
  - No database queries executed (or no rows changed)
```

#### TC-WH-009: Unknown external_reference (order not found) → HTTP 200, no crash

```
Setup:
  Mock MP API → { status: 'approved', external_reference: 'nonexistent-uuid', ... }

Assertions:
  - Response: HTTP 200 (acknowledge to prevent Mercado Pago retry storm)
  - Logs: console.error called with "No order found for external_reference"
```

#### TC-WH-010: Mercado Pago API failure → HTTP 500, error logged

```
Setup:
  Mock fetch for MP API to throw network error (TypeError)

Assertions:
  - Response: HTTP 500
  - Logs: console.error with context: 'mp-webhook' AND context: 'getPaymentDetails'
```

AC coverage: "All errors logged with `console.error({ context, error })` format"

#### TC-WH-011: Missing x-signature header → HTTP 400

```
Request:
  POST /functions/v1/mp-webhook
  (no x-signature header)

Assertions:
  - Response: HTTP 400, body = "Missing signature headers"
```

#### TC-WH-012: Missing x-request-id header → HTTP 400

```
Request:
  POST /functions/v1/mp-webhook
  x-signature: <present>
  (no x-request-id header)

Assertions:
  - Response: HTTP 400, body = "Missing signature headers"
```

---

## Error Logging Format Verification

Every error path must produce structured logs in this exact format:

```typescript
console.error({
  context: 'mp-webhook' | 'getPaymentDetails',
  error: <Error | string | object>,
  // optional contextual fields:
  orderId?: string,
  paymentId?: string,
  tenantId?: string,
  external_reference?: string,
  xRequestId?: string,
});
```

Verify by asserting on `console.error` spy calls in each test covering an error path.

---

## Manual Testing with cURL

### Prerequisites

```bash
export WEBHOOK_URL="https://<project-ref>.supabase.co/functions/v1/mp-webhook"
export MP_WEBHOOK_SECRET="<your_test_secret>"
```

### Generate Signature (Node.js script)

```javascript
const { createHmac } = require('crypto');
const paymentId = '12345678';
const requestId = 'manual-test-001';
const ts = String(Date.now());
const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`;
const v1 = createHmac('sha256', process.env.MP_WEBHOOK_SECRET).update(manifest).digest('hex');
console.log(`x-signature: ts=${ts},v1=${v1}`);
console.log(`x-request-id: ${requestId}`);
```

### Send Valid Webhook

```bash
curl -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -H "x-signature: ts=<TS>,v1=<V1>" \
  -H "x-request-id: manual-test-001" \
  -d '{"action":"payment.updated","api_version":"v1","data":{"id":"12345678"},"date_created":"2024-01-15T10:30:00.000-03:00","id":98765432,"live_mode":false,"type":"payment","user_id":"123456789"}'
```

Expected: HTTP 200, body: "OK"

### Send Tampered Payload

```bash
# Use valid signature for id=12345678 but send a different id
curl -X POST "$WEBHOOK_URL" \
  -H "Content-Type: application/json" \
  -H "x-signature: ts=<TS>,v1=<V1_FOR_12345678>" \
  -H "x-request-id: manual-test-002" \
  -d '{"action":"payment.updated","api_version":"v1","data":{"id":"99999999"},"date_created":"2024-01-15T10:30:00.000-03:00","id":98765432,"live_mode":false,"type":"payment","user_id":"123456789"}'
```

Expected: HTTP 400, body: "Invalid signature"

### Send Replay Attack

```bash
# Use old timestamp (>5 min ago) — regenerate signature with stale ts
node -e "
  const { createHmac } = require('crypto');
  const ts = String(Date.now() - 6 * 60 * 1000);
  const v1 = createHmac('sha256', process.env.MP_WEBHOOK_SECRET)
    .update('id:12345678;request-id:replay-test;ts:' + ts + ';')
    .digest('hex');
  console.log('ts=' + ts + ',v1=' + v1);
"
```

Expected: HTTP 400, body: "Invalid signature"

---

## Acceptance Criteria Checklist

| # | Acceptance Criterion | Test(s) | Status |
|---|---|---|---|
| 1 | Valid signature + approved payment → order status = `confirmed` | TC-WH-001 | [ ] |
| 2 | Valid signature + approved payment → WhatsApp confirmation triggered | TC-WH-001 | [ ] |
| 3 | Tampered payload → HTTP 400, order unchanged | TC-WH-002 | [ ] |
| 4 | Replay attack (ts > 5 min) → HTTP 400 | TC-WH-003, TC-VW-004, TC-VW-005 | [ ] |
| 5 | Duplicate delivery → idempotent, no double-sends | TC-WH-004 | [ ] |
| 6 | All errors logged with `console.error({ context, error })` | TC-WH-010, TC-GPD-002, TC-GPD-003 | [ ] |

---

## Deployment Instructions

```bash
# Deploy the Edge Function (no Supabase JWT required — public endpoint)
supabase functions deploy mp-webhook --no-verify-jwt

# Set secrets in the Supabase project
supabase secrets set MP_WEBHOOK_SECRET="<from_mercadopago_dashboard>"
supabase secrets set MP_ACCESS_TOKEN="<from_mercadopago_dashboard>"

# Register the webhook URL in Mercado Pago Developer Dashboard:
#   URL:    https://<project-ref>.supabase.co/functions/v1/mp-webhook
#   Events: payment (payment.created + payment.updated)
```

---

## Running Tests

```bash
# Unit tests — verifyMercadoPagoWebhook (10 HMAC test vectors)
deno test --allow-env src/tests/unit/verifyWebhook.test.ts

# Unit tests — wasender templates and client
deno test --allow-env src/tests/unit/wasender.test.ts

# Unit tests — getPaymentDetails
deno test --allow-net src/tests/unit/getPaymentDetails.test.ts

# Integration tests — mp-webhook handler logic (5 tests, no real network/DB)
deno test --allow-env src/tests/integration/mpWebhookHandler.test.ts

# Integration tests — provisioning flow (requires: supabase start)
supabase start
deno test --allow-net --allow-env src/tests/integration/provisioning.test.ts

# TypeScript type check
deno check src/supabase/functions/mp-webhook/index.ts
```

---

## Unit Test Vectors — verifyMercadoPagoWebhook

File: `src/tests/unit/verifyWebhook.test.ts`

All signatures in positive test cases are generated programmatically using
`node:crypto` `createHmac('sha256', secret)` — no hardcoded HMAC values.

| ID | Description | Payload | x-signature | Expected |
|---|---|---|---|---|
| TV-001 | Valid signature, current timestamp | `{"data":{"id":"12345678"},...}` | `ts=<now>,v1=<correct_hmac>` | `true` |
| TV-002 | Correct HMAC but ts is 6 minutes old | valid | `ts=<now-6min>,v1=<correct_hmac>` | `false` |
| TV-003 | ts is in the future by > 5 minutes | valid | `ts=<now+6min>,v1=<correct_hmac>` | `false` |
| TV-004 | Payload body tampered (extra whitespace) | original + trailing space | `ts=<now>,v1=<hmac_for_original>` | `false` |
| TV-005 | v1 value truncated by 1 character | valid | `ts=<now>,v1=<64_char_hmac_minus_1>` | `false` |
| TV-006 | Wrong secret used to compute signature | valid | `ts=<now>,v1=<hmac_wrong_secret>` | `false` |
| TV-007 | Missing ts field in x-signature | valid | `v1=<some_hmac>` | `false` |
| TV-008 | Missing v1 field in x-signature | valid | `ts=<now>` | `false` |
| TV-009 | Empty x-signature string | valid | `""` | `false` |
| TV-010 | data.id contains special chars `12345_abc-!@#` | `{"data":{"id":"12345_abc-!@#"},...}` | `ts=<now>,v1=<correct_hmac>` | `true` |

---

## Integration Tests — mpWebhookHandler

File: `src/tests/integration/mpWebhookHandler.test.ts`

These tests exercise the full handler logic using mock injectable factories
for the Supabase client and `fetch`. No real database or network connections
are made.

| ID | Description | Setup | Expected |
|---|---|---|---|
| IT-001 | Valid approved webhook → order confirmed + WhatsApp sent | Order `payment_status='pending'`; MP returns `approved` | HTTP 200; order `payment_status='approved'`, `status='confirmed'`, `payment_approved_at` set; wasender called once with `template='order_confirmed'`; 1 `billing_usage_event` inserted |
| IT-002 | Duplicate webhook delivery → idempotent | Order already `payment_status='approved'` | HTTP 200; wasender NOT called; no new billing event; order state unchanged |
| IT-003 | Invalid (tampered) signature → HTTP 400, order unchanged | Valid order, tampered x-signature | HTTP 400; order still `payment_status='pending'`; getPaymentDetails NOT called; wasender NOT called |
| IT-004 | Replay attack (ts 10 min old) → HTTP 400 | Valid order, stale timestamp in x-signature | HTTP 400; order still `payment_status='pending'` |
| IT-005 | Rejected payment → order payment_status='rejected' | Order `payment_status='pending'`; MP returns `rejected` | HTTP 200; order `payment_status='rejected'`; status NOT `'confirmed'`; wasender NOT called; no billing event |

---

## Acceptance Criteria Checklist (GAMMA-01-003)

| # | Acceptance Criterion | Test(s) | Status |
|---|---|---|---|
| 1 | All 10 HMAC test vectors pass/fail as expected | TV-001 through TV-010 | [x] |
| 2 | Integration test: valid webhook → order approved + WhatsApp sent | IT-001 | [x] |
| 3 | Integration test: duplicate webhook → idempotent (no double-send) | IT-002 | [x] |
| 4 | Tampered payload → HTTP 400, order unchanged | IT-003 | [x] |
| 5 | Replay attack → HTTP 400 rejected | IT-004 (+ TV-002, TV-003) | [x] |
| 6 | All test assertions use precise matchers (no `expect(true).toBe(true)`) | All tests | [x] |

---

*Last updated: 2026-03-25 | Sprint 1 | GAMMA-01-003*
