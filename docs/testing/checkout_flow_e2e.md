# Checkout Flow E2E Test Plan
*Project Tapatío Cloud — Playwright End-to-End Tests*

## Objective
Validate the complete customer purchase journey from storefront landing through payment confirmation and WhatsApp notification dispatch. Tests cover all 3 async payment methods (OXXO, SPEI, Cash).

## Prerequisites
- Dev server running at `http://localhost:5173`
- Edge Functions running via `supabase functions serve`
- Test tenant `demo` provisioned with seed data (3 categories, 5 products with modifiers)
- Mercado Pago API mocked via Mock Service Worker (MSW)
- Wasender API mocked via MSW
- Playwright installed: `npx playwright install chromium`

## Test Cases

### Suite A: OXXO Payment Flow

**A-001: Full OXXO checkout journey**

| Step | Action | Expected |
|------|--------|----------|
| 1 | Navigate to `/demo` | Storefront loads, category nav visible |
| 2 | Verify category tabs | At least 1 category tab visible |
| 3 | Click first product | Product modal opens with name + price |
| 4 | Select required modifier (if any) | Option highlighted, running total updates |
| 5 | Click "Agregar al carrito" | Cart badge shows "1" |
| 6 | Click cart icon → cart drawer opens | Items listed with correct price |
| 7 | Click "Continuar" | Customer details form shown |
| 8 | Fill: Nombre=Juan García, Teléfono=5512345678 | Fields accept input |
| 9 | Click "Continuar" | Payment method screen shown |
| 10 | Select OXXO | OXXO card highlighted |
| 11 | Click "Realizar pedido" | Loading spinner shows |
| 12 | Wait for confirmation screen | OXXO reference number (16 digits) displayed |
| 13 | Verify expiry date shown | Date in es-MX format |
| 14 | Verify "Abrir WhatsApp" button | Button visible and has wa.me href |
| 15 | Assert MSW: Wasender received `payment_pending_oxxo` message | Message body contains OXXO reference |
| 16 | Assert MSW: Wasender received `order_received` message | Message body contains items summary |

**A-002: OXXO confirmation screen persists on page reload**
- Reload confirmation page → still shows OXXO instructions (not blank)

### Suite B: SPEI Payment Flow

**B-001: Full SPEI checkout journey**
- Steps 1–10 same as A-001, select SPEI instead
- Step 12: CLABE (18 digits) displayed
- Step 13: Bank name "STP" shown
- Step 15: Assert Wasender received `payment_pending_spei` with CLABE in body

### Suite C: Cash Payment Flow

**C-001: Cash checkout (no payment API call)**
- Select "Efectivo" payment method
- Assert MSW: Mercado Pago API NOT called
- Confirmation screen shows "Tu pedido ha sido recibido"
- Assert Wasender received `order_received` to kitchen number

### Suite D: Cart & Modifier Validation

**D-001: Required modifier blocks cart add**
- Open product with required modifier group
- Click "Agregar al carrito" without selecting modifier
- Assert: error message shown, item NOT added to cart

**D-002: Multi-select modifier max enforcement**
- Product with multi modifier (max: 2)
- Select 3 options
- Assert: 3rd option rejected OR counter shows "máximo 2"

**D-003: Cart persists across page reload**
- Add item to cart
- Reload page
- Assert: cart badge still shows item count

### Suite E: Admin Order Queue

**E-001: New order appears in admin queue (Realtime)**
- Open admin queue at `/demo/admin`
- In second browser context: place new order
- Assert: order appears in admin queue within 3 seconds (no manual refresh)

**E-002: Confirm payment via admin dashboard**
- Admin opens cash order with `pending_verification` status
- Click "Confirmar Pago"
- Assert: order status badge updates to "Confirmado"
- Assert: Wasender received `order_confirmed` message

## Pass Criteria
- All test suites pass in headless Chromium
- Tests complete in under 3 minutes total
- Zero flaky tests (3 consecutive CI runs stable)

## Rollback Procedure
1. MSW intercepts all external API calls — no real charges made
2. Delete test orders: `DELETE FROM orders WHERE customer_phone = '+525512345678'`
3. Restart dev server to clear in-memory state

---

## Backend API Contract — `POST /functions/v1/create-order`

*Reference for test authors writing MSW handlers and integration tests.*

### Overview

Public endpoint — no `Authorization` header required from the storefront client.
The function uses the Supabase **service role key** internally to bypass RLS.

### Request

```
POST /functions/v1/create-order
Content-Type: application/json
```

```jsonc
{
  "tenant_slug": "demo",                          // string, min 1 char
  "location_id": "uuid",                          // UUID of the location
  "customer_name": "Juan García",                 // 1–100 chars
  "customer_phone": "+525512345678",              // E.164, must match /^\+52\d{10}$/
  "customer_email": "juan@example.com",           // optional, valid email
  "delivery_address": "Calle 5 de Mayo 42",       // optional
  "notes": "Sin picante",                         // optional
  "payment_method": "oxxo",                       // "spei" | "oxxo" | "cash" | "bank_transfer"
  "items": [
    {
      "product_id": "uuid",                       // UUID of a product in tenant catalog
      "quantity": 2,                              // integer 1–99
      "modifier_option_ids": ["uuid", "uuid"],    // UUIDs of selected modifier options
      "notes": "sin cebolla"                      // optional per-item note
    }
  ]
}
```

### Response — 201 Created

```jsonc
{
  "order_id": "uuid",
  "order_number": 42,
  "total_mxn": 156.00,
  "payment_method": "oxxo",
  "payment_reference": "1234567890123456",        // CLABE (SPEI) or OXXO barcode; absent for cash/bank_transfer
  "payment_detail_url": "https://www.mercadopago.com.mx/...", // MP instructions URL; absent for cash/bank_transfer
  "oxxo_expiry": "2026-03-27T18:00:00.000Z"       // ISO 8601; present only for OXXO
}
```

### Error Responses

| HTTP | `error` field (es-MX) | Trigger |
|------|----------------------|---------|
| 400  | Validation message   | Zod parse failure (bad phone, missing fields, etc.) |
| 405  | Método no permitido  | Non-POST request |
| 422  | Restaurante no encontrado | `tenant_slug` does not match an active tenant |
| 422  | Ubicación no válida  | `location_id` not found or not owned by tenant |
| 422  | Producto no encontrado: `{id}` | `product_id` not in tenant catalog |
| 422  | Producto no disponible: `{name}` | Product exists but `is_active = false` |
| 422  | Modificador no encontrado o inactivo: `{id}` | Modifier option ID invalid or inactive |
| 422  | El producto `"..."` requiere al menos N selección(es)... | Required modifier group not satisfied |
| 422  | El producto `"..."` no puede tener más de N selección(es)... | Modifier group max_selections exceeded |
| 500  | Error interno ... | Database errors |
| 502  | El pedido fue creado pero hubo un error al iniciar el pago ... | MP API failure after order insert |

### Pricing Rules

- **All prices are computed server-side.** The client never submits prices.
- `unit_price_mxn = product.base_price + SUM(modifier_option.price_delta)`
- `item_total = unit_price_mxn × quantity`
- `total_mxn = SUM(item_totals)` — rounded to 2 decimal places; no delivery fee in v1.

### Payment Flow by Method

| Method | MP API called | payment_status after create | WhatsApp to customer | WhatsApp to kitchen |
|--------|--------------|----------------------------|----------------------|---------------------|
| `spei` | Yes — POST /v1/payments (bank_transfer) | `pending` | `payment_pending_spei` with CLABE | `order_received` |
| `oxxo` | Yes — POST /v1/payments (oxxo) | `pending` | `payment_pending_oxxo` with barcode ref + expiry | `order_received` |
| `cash` | No | `pending_verification` | None | `order_received` |
| `bank_transfer` | No | `pending_verification` | None | `order_received` |

### WhatsApp Template Variables

**`payment_pending_spei`**
```jsonc
{ "customer_name": "...", "order_id": "42", "clabe": "646180111800000000", "amount_mxn": "156.00" }
```

**`payment_pending_oxxo`**
```jsonc
{ "customer_name": "...", "order_id": "42", "oxxo_reference": "1234567890123456", "amount_mxn": "156.00", "expiry_date": "2026-03-27T18:00:00.000Z" }
```

**`order_received`** (sent to `location.whatsapp_number`)
```jsonc
{ "order_id": "42", "items_summary": "2x Tacos al Pastor + Salsa Verde\n1x Agua de Jamaica", "total_mxn": "156.00" }
```

### MSW Handler Stubs (TypeScript)

```typescript
// Mock MP SPEI payment
rest.post('https://api.mercadopago.com/v1/payments', (_req, res, ctx) =>
  res(ctx.json({
    id: 9999,
    status: 'pending',
    transaction_details: {
      external_resource_url: 'https://www.mercadopago.com.mx/sandbox/payments/9999/spei',
      financial_institution: 'STP',
      bank_transfer_id: '646180111800000001',
    },
  })),
);

// Mock MP OXXO payment
rest.post('https://api.mercadopago.com/v1/payments', (_req, res, ctx) =>
  res(ctx.json({
    id: 9998,
    status: 'pending',
    transaction_details: {
      external_resource_url: 'https://www.mercadopago.com.mx/sandbox/payments/9998/oxxo',
    },
    barcode: { content: '1234567890123456' },
    date_of_expiration: new Date(Date.now() + 48 * 3600_000).toISOString(),
  })),
);
```

### Environment Variables Required

| Variable | Description |
|----------|-------------|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key (never exposed to client) |
| `MERCADOPAGO_ACCESS_TOKEN` | MP production or sandbox access token |
