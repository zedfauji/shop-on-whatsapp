# Master Research Plan
*Project Tapatío Cloud — Generated: 2026-03-25*

---

## 1. Take.app Feature Parity Map

### 1.1 Catalog Architecture

**Sources:** take.app help center, engati.com, commercetools.com

**Nested Categories:**
- Take.app supports up to **3 levels** of category depth (e.g., "Pizza > NY Style > Tomato Cheese Pizza").
- Internally structured as a self-referencing hierarchy using `parent_id` to link subcategories to main categories.
- Categories are managed via the admin panel: name, visibility, included products, and sort order are all configurable.
- Category sequence can be reordered via drag-and-drop in the UI.
- **WhatsApp Catalog Sync Limitation:** The WhatsApp Business catalog sync does NOT support nested categories — products are flattened into WhatsApp "Collections" during sync. This means our storefront must render the nested tree independently of WhatsApp catalog limitations.

**Product Data Shape:**

```typescript
interface TakeAppProduct {
  id: string;
  name: string;
  description: string;
  base_price: number;            // Decimal, in local currency
  original_price?: number;       // For discount display
  price_per_unit?: string;       // e.g., "por kg"
  images: string[];              // Up to multiple high-res images or videos
  video_url?: string;
  link?: string;                 // External product URL
  sku: string;                   // Unique item code
  tags: string[];
  stock_qty?: number;            // Inventory level
  is_active: boolean;
  category_id: string;
  modifier_groups: ModifierGroup[];
}
```

**Inventory Toggling:**
- Per-SKU toggle: `is_active` boolean on each product controls availability.
- Out-of-stock items can be hidden or shown as unavailable.
- Bulk product updates supported via CSV upload.
- No documented per-modifier or per-category global inventory toggle — handled at product level.

### 1.2 Checkout State Machine

**Sources:** take.app help center, multiple YouTube tutorials

```mermaid
stateDiagram-v2
    [*] --> Landing : Customer scans QR / opens link
    Landing --> Menu : Browse catalog
    Menu --> ProductDetail : Select product
    ProductDetail --> ModifierSelection : Product has required modifiers
    ModifierSelection --> Cart : Confirm modifiers + add to cart
    ProductDetail --> Cart : No modifiers required
    Cart --> CustomerDetails : Proceed to checkout
    CustomerDetails --> PaymentChoice : Name, phone, address filled
    PaymentChoice --> OnlinePayment : Select card / SPEI / OXXO
    PaymentChoice --> CashOrTransfer : Select cash / bank transfer
    OnlinePayment --> PaymentGateway : Redirect to Mercado Pago
    PaymentGateway --> Confirmation : Payment approved
    CashOrTransfer --> PendingConfirmation : Admin verifies manually
    Confirmation --> WhatsAppRedirect : wa.me deep link with pre-filled order summary
    PendingConfirmation --> WhatsAppRedirect : After admin confirms

    note right of WhatsAppRedirect
      WhatsApp redirect is triggered via
      window.location.href = "https://wa.me/[NUMBER]?text=[ENCODED_ORDER]"
      at order confirmation stage.
    end note
```

**Data collected at each step:**
| Screen | Data Collected |
|--------|---------------|
| Landing | tenant_slug (from URL subdomain) |
| Menu | — (browse only) |
| ProductDetail | product_id, quantity |
| ModifierSelection | modifier_option_ids[], quantities |
| Cart | cart items array, subtotal |
| CustomerDetails | customer_name, customer_phone (+52 format), delivery_address? |
| PaymentChoice | payment_method (card/spei/oxxo/cash/transfer) |
| OnlinePayment | payment_reference (from MP) |
| Confirmation | order_id, payment_status |

**WhatsApp Redirect Mechanism:**
- Triggered at order confirmation screen after payment approved (or after order placed for cash).
- Uses `wa.me` deep link: `https://wa.me/521XXXXXXXXXX?text=[URLEncoded message with order summary]`
- The message is pre-filled in the customer's WhatsApp compose box — customer sends to the business.
- For automatic kitchen notification: backend sends message via Wasender API to business's WhatsApp number.

### 1.3 Admin Dashboard Features

**Sources:** take.app help center

**Order Management:**
- Real-time order queue with status filters: pending, confirmed, preparing, ready, delivered, cancelled.
- Order history with date/time range filtering.
- Per-order detail view: items, modifiers, customer info, payment status.
- Manual status update buttons per order.
- Order notes/cancellation reason field.

**Store Customization:**
- Logo upload, brand color selection, banner image.
- Business hours (per day of week, with open/close toggles).
- Delivery zones: polygon drawing on map OR radius from address.
- Minimum order amount, delivery fee configuration.
- Social links (WhatsApp, Instagram, Facebook).

**Multi-Location:**
- Each account can have multiple "locations" (branches).
- Each location has its own catalog, hours, and WhatsApp number.
- Unified billing under one account/tenant.

**Modifier Implementation Detail:**
```typescript
interface ModifierGroup {
  id: string;
  name: string;                     // e.g., "Tamaño", "Extras"
  type: 'single' | 'multi';         // radio vs checkbox
  is_required: boolean;
  min_selections: number;           // For multi: minimum choices
  max_selections: number;           // For multi: maximum choices (0 = unlimited)
  options: ModifierOption[];
}

interface ModifierOption {
  id: string;
  name: string;                     // e.g., "Grande", "Jalapeños"
  price_delta: number;              // Additional cost (can be 0)
  is_default: boolean;
  is_active: boolean;
}
```

---

## 2. Wasender API Specification

**Source:** wasenderapi.com official documentation

**Base URL:** `https://www.wasenderapi.com/api/`

**Authentication:**
- Method: Bearer Token in Authorization header
- Per-session API Key: `Authorization: Bearer {SESSION_API_KEY}` — generated after connecting a WhatsApp session
- Personal Access Token (account-level): `Authorization: Bearer {PAT}` — from Settings > Personal Access Token

**Endpoints:**

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/send-message` | Session API Key | Send text/media message |
| GET | `/api/whatsapp-sessions` | PAT | List all sessions |
| POST | `/api/whatsapp-sessions` | PAT | Create new session |
| GET | `/api/whatsapp-sessions/{id}` | PAT | Get session details + QR |
| PUT | `/api/whatsapp-sessions/{id}` | PAT | Update session (webhook URL) |

**Send Message Payload:**
```typescript
interface WasenderSendMessageRequest {
  to: string;        // E.164 format: "521XXXXXXXXXX" for Mexico
  text?: string;     // Text message body
  image?: {
    url: string;     // Public image URL
    caption?: string;
  };
  document?: {
    url: string;
    filename: string;
    caption?: string;
  };
  audio?: { url: string };    // Sent as voice note
  video?: { url: string; caption?: string };
}

interface WasenderSendMessageResponse {
  success: boolean;
  message_id: string;
  timestamp: number;
}
```

**Rate Limits:**
| Plan | Messages/min | Daily Cap |
|------|-------------|-----------|
| Trial | 1 req/min | 50/day |
| Paid (Basic/Pro/Plus/Business) | 256 req/min | Unlimited |
| Account Protection Mode | 1 req/5 sec (overrides plan limit) | — |

Additional limits:
- Group metadata: 10 req/min
- Contact picture: 60 req/min, 1,000 req/day
- Check number on WhatsApp: 60 req/min
- Global concurrent request limit enforced per session; recommend 1–5 concurrent workers max.

Rate limit response headers: `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`

**Webhook Registration:**
- Configure via WhatsApp Session settings in Wasender dashboard OR via PUT `/api/whatsapp-sessions/{id}`
- Webhook URL must be publicly accessible HTTPS endpoint
- Optional Webhook Secret for signature verification (`X-Webhook-Signature` header)
- Respond with `200 OK` within timeout to acknowledge

**Webhook Events:**
| Event | Trigger |
|-------|---------|
| `messages.received` | Incoming message from customer |
| `message-receipt.update` | Delivery/read receipt status change |
| Session events | Session connected/disconnected |

**Delivery Receipt Payload:**
```typescript
interface WasenderDeliveryReceiptPayload {
  event: 'message-receipt.update';
  data: {
    messages: {
      key: {
        id: string;         // message_id
        remoteJid: string;  // recipient phone
        fromMe: boolean;
      };
      messageBody: {
        status: 'sent' | 'delivered' | 'read';
        timestamp: number;
      };
    };
  };
}
```

---

## 3. Mercado Pago Integration Map

**Source:** mercadopago.com.mx developer documentation

**Base API URL:** `https://api.mercadopago.com`

**Authentication:** Access Token in Authorization header: `Authorization: Bearer {ACCESS_TOKEN}`

### 3.1 Checkout Pro

Redirect-based payment flow. Customer is redirected to Mercado Pago's hosted checkout page.

**Flow:**
1. Backend creates preference: `POST /checkout/preferences`
2. Response includes `init_point` URL (production) and `sandbox_init_point` (sandbox)
3. Customer redirected to `init_point`
4. After payment: MP redirects to `back_urls.success` / `back_urls.failure` / `back_urls.pending`
5. Webhook fires with `payment` topic to configured notification URL

**Create Preference Payload:**
```typescript
interface CheckoutProPreference {
  items: Array<{
    id: string;
    title: string;
    quantity: number;
    unit_price: number;
    currency_id: 'MXN';
  }>;
  payer: { email: string; name?: string; phone?: { number: string } };
  back_urls: {
    success: string;
    failure: string;
    pending: string;
  };
  auto_return: 'approved' | 'all';
  notification_url: string;   // Webhook URL
  external_reference: string; // Your order_id
  expires: boolean;
  expiration_date_to?: string; // ISO 8601
}
```

### 3.2 API Transparente (Checkout API)

Card-on-site tokenization without redirect. PCI SAQ A eligible.

**Flow:**
1. Frontend loads `MercadoPago.js` with `publicKey`
2. Customer enters card data → MP.js creates secure card token (valid 7 days, single use)
3. Token sent to backend
4. Backend submits to `POST /v1/payments` with token + amount + payer info
5. Response: `status: 'approved' | 'pending' | 'rejected'`
6. For 3DS: `status: 'pending'` with `action_required` → redirect to `three_ds_info.external_resource_url`

**Payment Request Payload (card):**
```typescript
interface TransparentCardPayment {
  transaction_amount: number;
  token: string;                  // Card token from MP.js
  description: string;
  installments: number;
  payment_method_id: string;      // e.g., 'visa', 'mastercard'
  payer: { email: string; identification?: { type: 'RFC' | 'CURP'; number: string } };
  external_reference: string;
  notification_url: string;
}
```

### 3.3 SPEI

SPEI (Sistema de Pagos Electrónicos Interbancarios) — Mexican interbank electronic transfer. Generates a unique CLABE for each payment.

**Flow:**
1. Order created → `POST /v1/payments` with `payment_method_id: 'bank_transfer'` and `transaction_amount`
2. Response includes:
   - `status: 'pending'`
   - `transaction_details.financial_institution`: bank name
   - `transaction_details.external_resource_url`: URL customer can use to view payment instructions
   - `transaction_details.bank_transfer_id`: unique CLABE or reference
3. Store `payment_reference = response.transaction_details.bank_transfer_id` on order
4. Send WhatsApp to customer with CLABE and amount
5. Webhook fires when transfer is credited: `status: 'approved'`
6. Trigger "order confirmed" WhatsApp on webhook

**SPEI Payment Request:**
```typescript
interface SpeiPayment {
  transaction_amount: number;
  payment_method_id: 'bank_transfer';
  payment_type_id: 'bank_transfer';
  payer: {
    email: string;
    identification: { type: 'RFC'; number: string };
    entity_type: 'individual';
  };
  external_reference: string;
  notification_url: string;
  currency_id: 'MXN';
}
```

**Status Transitions:**
- `pending` → customer sees CLABE, makes transfer
- `approved` → bank credited, webhook fires
- `cancelled` → expired or voided (auto-cancel if not paid within configured window)

### 3.4 OXXO Pay

Cash payment at OXXO convenience stores. Generates a 16-digit barcode reference.

**Flow:**
1. Order created → `POST /v1/payments` with `payment_method_id: 'oxxo'`
2. Response includes:
   - `status: 'pending'`
   - `transaction_details.external_resource_url`: URL containing printable barcode/voucher
   - `barcode.content`: raw barcode string (16 digits)
   - `date_of_expiration`: ISO 8601 datetime
3. Store `payment_reference = response.barcode.content` and `expiry = response.date_of_expiration`
4. Send WhatsApp to customer with barcode image URL and reference number
5. Webhook fires when payment is made at OXXO: `status: 'approved'` (typically within 10 minutes of payment)
6. Payment reflected within 10 min or next business hours after OXXO processes

**OXXO Payment Request:**
```typescript
interface OxxoPayment {
  transaction_amount: number;
  payment_method_id: 'oxxo';
  payment_type_id: 'ticket';
  payer: { email: string; first_name: string; last_name: string };
  external_reference: string;
  date_of_expiration: string;  // ISO 8601; minimum 3 days out recommended
  notification_url: string;
  currency_id: 'MXN';
}
```

**Expiration Logic:**
- Recommend setting at least 3 days from creation; 48 hours minimum practical.
- If customer pays after expiration: auto-refunded to their MP account.
- Auto-cancelled after 30 days if not paid.

### 3.5 Webhook Verification

**Source:** mercadopago.com.mx, mercadopago.com.co developer docs

MP sends webhooks with `x-signature` header. Verification uses **HMAC-SHA256**.

**`x-signature` header format:**
```
ts=1742505638683,v1=ced36ab6d33566bb1e16c125819b8d840d6b8ef136b0b9127c76064466f5229b
```

**Verification Algorithm:**
1. Parse `ts` and `v1` from `x-signature` header
2. Get `data.id` from webhook JSON body
3. Get `x-request-id` header value
4. Construct manifest string: `id:{data.id};request-id:{x-request-id};ts:{ts};`
5. Compute `HMAC-SHA256(key=SECRET, data=manifest_string)` → hex string
6. Compare computed hash with `v1` — must match exactly
7. Optionally validate timestamp `ts` is within ±5 minutes of current time (replay attack protection)

**Secret:** Found in Mercado Pago developer dashboard → "Your integrations" → "Webhooks" section

**Webhook Payload Structure:**
```typescript
interface MercadoPagoWebhookPayload {
  action: 'payment.created' | 'payment.updated';
  api_version: string;
  data: { id: string };  // payment ID — must call GET /v1/payments/{id} to get details
  date_created: string;
  id: number;
  live_mode: boolean;
  type: 'payment';
  user_id: string;
}
```

**Important:** The webhook only contains the payment `id`. You must call `GET /v1/payments/{id}` with your Access Token to fetch the actual payment status and details.

---

## 4. Gaps & Risks

| # | Gap / Risk | Severity | Mitigation |
|---|-----------|----------|-----------|
| 1 | Wasender media-upload endpoint not explicitly documented (for sending OXXO barcode images) | Medium | Use image URL approach instead of uploading; host images on Supabase Storage |
| 2 | SPEI CLABE availability: MP may return a single CLABE per merchant account, not per-payment — needs sandbox testing | High | Test in MP sandbox; implement fallback to show bank transfer instructions |
| 3 | Take.app does not expose its internal API — all parity must be reimplemented, not integrated | Low | Already accounted for: we are building a clone, not an integration |
| 4 | Wasender webhook delivery to Supabase Edge Function requires public HTTPS URL (available automatically on Supabase) | Low | Noted; Edge Function URL is auto-public |
| 5 | OXXO payment webhooks can arrive with delays of "up to 2 business hours" in some cases | Medium | UI must show "Pago en proceso de verificación" state; auto-polling fallback |
| 6 | Mercado Pago API Transparente (card) for Mexico requires PCI compliance acknowledgment during merchant setup | Medium | Use Checkout Pro as primary method; API Transparente as P2 feature |
| 7 | Wasender QR-code-based session authentication requires manual scan when session expires | High | Implement session health check + automated alert to admin when re-auth needed |
