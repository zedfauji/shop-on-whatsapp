# Mercado Pago Integration Specification
*Project Tapatío Cloud — Mexico Payment Layer*

---

## Base Configuration

| Parameter | Value |
|-----------|-------|
| Base URL | `https://api.mercadopago.com` |
| Auth Header | `Authorization: Bearer {MERCADOPAGO_ACCESS_TOKEN}` |
| Content-Type | `application/json` |
| Currency | `MXN` |
| Webhook Secret Source | MP Dashboard → Your integrations → Webhooks |

---

## SPEI Flow (Sistema de Pagos Electrónicos Interbancarios)

### Step 1 — Create SPEI Payment

**Endpoint:** `POST /v1/payments`

**Request:**
```typescript
const speiPaymentRequest = {
  transaction_amount: 350.00,          // MXN, from order.total_mxn
  payment_method_id: 'bank_transfer',
  payment_type_id: 'bank_transfer',
  payer: {
    email: 'cliente@email.com',
    entity_type: 'individual',
    identification: {
      type: 'RFC',
      number: 'XXXX123456XXX',          // Optional; omit if not available
    },
  },
  external_reference: 'ORDER_UUID',    // Our orders.id
  notification_url: 'https://[project].supabase.co/functions/v1/mp-webhook',
  currency_id: 'MXN',
};
```

**Response (status 201):**
```typescript
interface SpeiPaymentResponse {
  id: number;                          // MP payment ID
  status: 'pending';
  transaction_details: {
    external_resource_url: string;     // Customer-facing payment instructions URL
    financial_institution: string;     // Bank name (e.g., "STP")
    bank_transfer_id: string;          // THE CLABE — 18 digits
  };
  date_of_expiration: string;          // ISO 8601
  external_reference: string;          // Echo of our order_id
}
```

**Storage:** `UPDATE orders SET payment_reference = response.transaction_details.bank_transfer_id, metadata = response WHERE id = order_id`

### Step 2 — WhatsApp Notification to Customer

Template: `payment_pending_spei`

```
Hola, {{customer_name}}. Su pedido #{{order_id}} está en espera de pago.

Realice su transferencia SPEI a:
*CLABE:* {{clabe}}
*Banco:* STP
*Monto:* ${{amount_mxn}} MXN

Su pedido se confirmará automáticamente al recibir el pago.
```

Variables: `customer_name`, `order_id` (last 8 chars), `clabe`, `amount_mxn` (formatted with commas)

### Step 3 — Webhook Confirmation

When SPEI transfer credited: MP sends `POST` to `notification_url` with:
```json
{ "action": "payment.updated", "data": { "id": "12345678" }, "type": "payment" }
```

Handler calls `GET /v1/payments/12345678` → confirms `status === 'approved'` → triggers `order_confirmed` WhatsApp.

**Status transitions:** `pending` → `approved` (transfer received) | `pending` → `cancelled` (expired)

---

## OXXO Pay Flow

### Step 1 — Create OXXO Payment

**Endpoint:** `POST /v1/payments`

**Request:**
```typescript
const oxxoPaymentRequest = {
  transaction_amount: 350.00,
  payment_method_id: 'oxxo',
  payment_type_id: 'ticket',
  payer: {
    email: 'cliente@email.com',
    first_name: 'Juan',
    last_name: 'García',
  },
  external_reference: 'ORDER_UUID',
  date_of_expiration: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(), // 48h
  notification_url: 'https://[project].supabase.co/functions/v1/mp-webhook',
  currency_id: 'MXN',
};
```

**Response (status 201):**
```typescript
interface OxxoPaymentResponse {
  id: number;
  status: 'pending';
  barcode: {
    content: string;                   // 16-digit OXXO reference
  };
  transaction_details: {
    external_resource_url: string;     // URL to printable barcode/voucher
  };
  date_of_expiration: string;          // ISO 8601
  external_reference: string;
}
```

**Storage:** `UPDATE orders SET payment_reference = response.barcode.content, metadata = response WHERE id = order_id`

### Step 2 — WhatsApp Notification to Customer

Template: `payment_pending_oxxo`

```
Hola, {{customer_name}}. Pague su pedido #{{order_id}} en cualquier OXXO.

*Referencia:* {{oxxo_reference}}
*Monto:* ${{amount_mxn}} MXN
*Válido hasta:* {{expiry_date}}

Presente este número en caja OXXO.
Ver detalles: {{detail_url}}
```

**Expiry Logic:**
- Create OXXO ticket with `date_of_expiration = NOW() + 48h` minimum.
- Recommend 72h for better customer experience.
- After expiration: MP auto-refunds to customer's MP wallet.
- Auto-cancellation: 30 days if completely ignored.

### Step 3 — Webhook Confirmation

Payment reflected within 10 minutes of OXXO scan (up to 2 business hours in rare cases).

Handler flow: identical to SPEI — receive webhook → fetch payment details → update order → send `order_confirmed` WhatsApp.

---

## Checkout Pro Flow

**Use case:** Card payments (primary redirect method for PCI simplicity)

### Create Preference

**Endpoint:** `POST /checkout/preferences`

**Request:**
```typescript
interface CheckoutProPreference {
  items: Array<{
    id: string;
    title: string;                     // Product name
    quantity: number;
    unit_price: number;
    currency_id: 'MXN';
  }>;
  payer: {
    name: string;
    email: string;
    phone: { area_code: '52'; number: string };
  };
  back_urls: {
    success: `https://${domain}/${slug}/checkout/success`;
    failure: `https://${domain}/${slug}/checkout/failure`;
    pending: `https://${domain}/${slug}/checkout/pending`;
  };
  auto_return: 'approved';
  notification_url: 'https://[project].supabase.co/functions/v1/mp-webhook';
  external_reference: string;          // order_id
  expires: true;
  expiration_date_to: string;          // ISO 8601, 24h from now
}
```

**Response:** `{ id: string, init_point: string, sandbox_init_point: string }`

Redirect customer to `init_point`. MP handles card form, 3DS, etc.

---

## API Transparente (Checkout API) — Card Tokenization

**Use case:** P2 feature — card tokenization without redirect (requires PCI SAQ A acknowledgment)

### Frontend Flow
```typescript
// 1. Load SDK
const mp = new MercadoPago(MERCADOPAGO_PUBLIC_KEY);

// 2. Customer enters card → create token
const cardToken = await mp.fields.createCardToken({
  cardNumber: '4111111111111111',
  cardholderName: 'JUAN GARCIA',
  cardExpirationMonth: '12',
  cardExpirationYear: '2029',
  securityCode: '123',
  identificationType: 'RFC',
  identificationNumber: 'XXXX123456XXX',
});
// cardToken.id = "ff8080814c11e237014c1ff593b57b4d"

// 3. Send token to backend — never send raw card data
await fetch('/functions/v1/create-order', {
  body: JSON.stringify({ ...orderData, card_token: cardToken.id }),
});
```

### Backend Payment Request
```typescript
interface TransparentCardPayment {
  transaction_amount: number;
  token: string;                        // From MP.js
  description: string;
  installments: 1;                      // No MSI in initial version
  payment_method_id: string;            // 'visa' | 'mastercard' | 'amex'
  payer: { email: string };
  external_reference: string;
  notification_url: string;
}
// POST /v1/payments
```

---

## Webhook Signature Verification (Mandatory)

### Implementation

```typescript
import { createHmac } from 'node:crypto';

export function verifyMercadoPagoWebhook(
  payload: string,           // Raw request body as string — DO NOT parse first
  xSignature: string,        // "ts=1742505638683,v1=ced36ab..."
  xRequestId: string,        // x-request-id header value
  secret: string             // From MP Dashboard → Webhooks section
): boolean {
  // 1. Parse ts and v1 from x-signature header
  const parts = xSignature.split(',');
  const ts = parts.find((p) => p.startsWith('ts='))?.split('=')[1] ?? '';
  const v1 = parts.find((p) => p.startsWith('v1='))?.split('=')[1] ?? '';
  if (!ts || !v1) return false;

  // 2. Replay attack protection: reject if timestamp > 5 minutes old
  const tsDiff = Math.abs(Date.now() - parseInt(ts, 10));
  if (tsDiff > 5 * 60 * 1000) return false;

  // 3. Extract data.id from payload
  let dataId: string;
  try {
    dataId = (JSON.parse(payload) as { data?: { id?: string } }).data?.id ?? '';
  } catch {
    return false;
  }
  if (!dataId) return false;

  // 4. Construct manifest string per MP specification
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;

  // 5. Compute HMAC-SHA256
  const computed = createHmac('sha256', secret).update(manifest).digest('hex');

  // 6. Constant-time comparison to prevent timing attacks
  if (computed.length !== v1.length) return false;
  let mismatch = 0;
  for (let i = 0; i < computed.length; i++) {
    mismatch |= computed.charCodeAt(i) ^ v1.charCodeAt(i);
  }
  return mismatch === 0;
}
```

### Webhook Handler Pattern

```typescript
// Edge Function: /functions/v1/mp-webhook
Deno.serve(async (req: Request) => {
  // Read raw body as string BEFORE parsing
  const rawBody = await req.text();
  const xSignature = req.headers.get('x-signature') ?? '';
  const xRequestId = req.headers.get('x-request-id') ?? '';
  const secret = Deno.env.get('MERCADOPAGO_WEBHOOK_SECRET')!;

  if (!verifyMercadoPagoWebhook(rawBody, xSignature, xRequestId, secret)) {
    console.error({ event: 'webhook_rejected', xSignature, xRequestId });
    return new Response('Unauthorized', { status: 400 });
  }

  const payload = JSON.parse(rawBody) as MercadoPagoWebhookPayload;
  // ... process payment
  return new Response('OK', { status: 200 });
});
```

### Edge Cases

| Scenario | Behavior |
|----------|----------|
| Duplicate webhook (same payment_id processed twice) | Idempotent: check `payment_approved_at IS NOT NULL` before updating |
| Webhook arrives before order row exists in DB | Log warning, return 200 (MP retries automatically) |
| Payment `status: 'pending'` (re-sent) | Ignore — no state change |
| Payment `status: 'rejected'` | Update `payment_status='rejected'`, send rejection message |
| Payment `status: 'cancelled'` | Update `payment_status='cancelled'`, send cancellation message |

---

## Manual Verification Workflow (Cash / Bank Transfer)

Applies when `payment_method IN ('cash', 'bank_transfer')`.

### Admin Dashboard Flow

1. **Order appears** in admin queue with `payment_status = 'pending_verification'` badge (amber color).
2. **Admin opens** order detail modal → sees customer info, ordered items, total.
3. **For bank_transfer:** customer may upload payment proof image → stored in Supabase Storage → URL in `orders.payment_proof_url`.
4. **Admin views** proof image in `PaymentVerificationModal`.
5. **"Confirmar Pago" action:**
   ```sql
   UPDATE orders
   SET payment_status = 'approved',
       payment_approved_at = NOW(),
       status = 'confirmed'
   WHERE id = {order_id} AND tenant_id = {tenant_id};
   ```
   → Triggers `order_confirmed` WhatsApp to customer.
6. **"Rechazar Pago" action:**
   ```sql
   UPDATE orders
   SET payment_status = 'rejected',
       cancellation_reason = {reason}
   WHERE id = {order_id} AND tenant_id = {tenant_id};
   ```
   → Sends WhatsApp: "Lo sentimos, no pudimos confirmar su pago para el pedido #{{order_id}}. Por favor contáctenos."
