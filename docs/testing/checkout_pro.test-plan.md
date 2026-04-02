# Checkout Pro Test Plan
**Ticket:** ALPHA-02-002
**Date:** 2026-03-26
**Environment:** Mercado Pago Sandbox + Supabase Local / Staging

---

## Scope

End-to-end validation of card payments via Mercado Pago Checkout Pro:
- Preference creation (`mp-checkout-pro` Edge Function)
- Order creation with `payment_method: card` (`create-order` Edge Function)
- IPN webhook handling for `payment.created` and `payment.updated` actions (`mp-webhook`)
- Preference expiry enforcement (24 hours)
- `external_reference` correlation in all Mercado Pago preference calls

---

## Prerequisites

| Item | Value |
|------|-------|
| `MERCADOPAGO_ACCESS_TOKEN` | Sandbox access token from MP Developer Dashboard |
| `MP_WEBHOOK_SECRET` | Secret configured in MP sandbox notification settings |
| `APP_DOMAIN` | `https://staging.example.com` (or ngrok tunnel for local) |
| `SUPABASE_URL` | Local or staging Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key for the project |
| Test tenant | Active tenant with a valid location in the DB |
| Test product | Active product with `base_price > 0` |

---

## TC-001 — `mp-checkout-pro`: Successful preference creation

**Given** valid request body with `order_id`, `tenant_id`, `customer_email`, `customer_name`, `items_summary`, `total_mxn`
**When** `POST /functions/v1/mp-checkout-pro` with `Authorization: Bearer <SERVICE_ROLE_KEY>`
**Then**
- [ ] HTTP 200
- [ ] Response body contains `init_point` (HTTPS URL starting with `https://www.mercadopago.com.mx/checkout/v1/redirect`)
- [ ] Response body contains `preference_id` (non-empty string)
- [ ] `orders.payment_reference` for the given `order_id` is updated to `preference_id`

---

## TC-002 — `mp-checkout-pro`: Preference expires in 24 hours

**Given** a preference created by TC-001
**When** querying `GET https://api.mercadopago.com/checkout/preferences/{preference_id}` with the access token
**Then**
- [ ] `expiration_date_to` is within ±60 seconds of `now + 24h`
- [ ] `expires` field is `true`

---

## TC-003 — `mp-checkout-pro`: `external_reference` equals `order_id`

**Given** a preference created by TC-001
**When** querying the preference via the MP API
**Then**
- [ ] `external_reference` equals the `order_id` UUID sent in the request

---

## TC-004 — `mp-checkout-pro`: Unauthenticated request rejected

**Given** no `Authorization` header (or wrong token)
**When** `POST /functions/v1/mp-checkout-pro`
**Then**
- [ ] HTTP 401

---

## TC-005 — `mp-checkout-pro`: Invalid request body rejected

**Given** request body missing `order_id`
**When** `POST /functions/v1/mp-checkout-pro` with valid auth
**Then**
- [ ] HTTP 400
- [ ] Response body contains `error` field describing the validation failure

---

## TC-006 — `create-order`: Card payment method returns `payment_detail_url`

**Given** a valid `CreateOrderRequest` with `payment_method: "card"` and a real product UUID
**When** `POST /functions/v1/create-order`
**Then**
- [ ] HTTP 201
- [ ] Response body contains `payment_detail_url` (the `init_point` URL)
- [ ] Response body contains `payment_reference` (the preference ID)
- [ ] `orders` row has `payment_method = 'card'`
- [ ] `orders.payment_reference` equals the preference ID

---

## TC-007 — `create-order`: Card payment does NOT set cash/bank_transfer pending_verification status

**Given** a successful card order from TC-006
**When** inspecting `orders.payment_status`
**Then**
- [ ] `payment_status` is `'pending'` (not `'pending_verification'`)

---

## TC-008 — `mp-webhook`: Approved card payment confirms order (`payment.created`)

**Given** the order from TC-006 with `payment_status = 'pending'`
**When** Mercado Pago posts a `payment.created` webhook with `status = 'approved'` and `external_reference = order_id`
**Then**
- [ ] HTTP 200 returned to Mercado Pago
- [ ] `orders.payment_status = 'approved'`
- [ ] `orders.status = 'confirmed'`
- [ ] `orders.payment_approved_at` is set (non-null ISO timestamp)
- [ ] `billing_usage_events` row inserted for the order
- [ ] `wasender-send` triggered (kitchen WhatsApp notification sent)

---

## TC-009 — `mp-webhook`: Approved card payment confirms order (`payment.updated`)

**Given** the order from TC-006 with `payment_status = 'pending'`
**When** Mercado Pago posts a `payment.updated` webhook with `status = 'approved'` and `external_reference = order_id`
**Then**
- [ ] Same assertions as TC-008

---

## TC-010 — `mp-webhook`: Idempotency — duplicate approved webhook is ignored

**Given** the order is already in `payment_status = 'approved'` (from TC-008 or TC-009)
**When** the same approved webhook is delivered again
**Then**
- [ ] HTTP 200
- [ ] `billing_usage_events` does NOT contain a duplicate row for the order
- [ ] No duplicate WhatsApp notification sent (wasender-send not called again)

---

## TC-011 — `mp-webhook`: Rejected card payment marks order as rejected

**Given** an order with `payment_status = 'pending'`
**When** Mercado Pago posts a `payment.updated` webhook with `status = 'rejected'`
**Then**
- [ ] HTTP 200
- [ ] `orders.payment_status = 'rejected'`
- [ ] `orders.status` unchanged from `'pending'`

---

## TC-012 — `mp-webhook`: Invalid HMAC signature rejected

**Given** a webhook POST with a tampered body or wrong `x-signature` header
**Then**
- [ ] HTTP 400
- [ ] Order is not modified

---

## TC-013 — `mp-webhook`: Unknown `external_reference` returns 200 without error

**Given** a webhook payload with `external_reference` not matching any order UUID or `payment_reference`
**Then**
- [ ] HTTP 200
- [ ] Error logged but no 500 returned (Mercado Pago does not retry)

---

## TC-014 — Sandbox end-to-end: Full card payment journey

1. `POST create-order` with `payment_method: card` — capture `payment_detail_url`
2. Open `payment_detail_url` in a browser, complete payment with MP sandbox test card
3. Wait up to 60 seconds for IPN webhook delivery
4. Verify `orders.status = 'confirmed'` and `orders.payment_status = 'approved'`
5. Verify WhatsApp kitchen notification received

**Expected result:** All steps pass with no manual intervention.

---

## Environment Cleanup

After each test run:
- Delete test orders from `orders` table
- Remove test `billing_usage_events` rows
- Cancel sandbox preferences via `DELETE https://api.mercadopago.com/checkout/preferences/{id}` if needed
