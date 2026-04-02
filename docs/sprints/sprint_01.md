# Sprint 01 — Project Tapatío Cloud
*Start: 2026-03-25 | Duration: 2 weeks*

---

## AGENT ALPHA — Backend / DevOps

---

## ALPHA-01-001: Supabase Project Bootstrap & CI/CD Pipeline

**Agent:** Alpha
**Sprint:** 1
**Priority:** P0
**Estimate:** 8 hours
**Dependencies:** None

### Context
The entire backend depends on a properly configured Supabase project with the correct schema, environment secrets, and automated deployment pipeline. Without this, no other backend ticket can proceed.

### Technical Specification
- **Files to create/modify:**
  - `supabase/migrations/001_initial_schema.sql` ✓ (exists)
  - `.github/workflows/deploy.yml`
  - `supabase/config.toml`
  - `.env.example`
  - `supabase/seed.sql`
- **API endpoints involved:** None (infrastructure only)
- **Data schemas:**
  ```typescript
  interface AppEnvVars {
    SUPABASE_URL: string;
    SUPABASE_ANON_KEY: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
    WASENDER_API_KEY: string;
    MERCADOPAGO_ACCESS_TOKEN: string;
    MERCADOPAGO_WEBHOOK_SECRET: string;
    APP_DOMAIN: string;
  }
  ```
- **External services:** Supabase

### Implementation Steps
1. Initialize Supabase CLI project: `supabase init` in project root
2. Configure `supabase/config.toml` with project reference and auth settings
3. Apply `001_initial_schema.sql` migration: `supabase db push`
4. Create `supabase/seed.sql` with one demo tenant (`slug: 'demo'`, owner: `demo@tapatiocloud.mx`)
5. Create `.env.example` documenting all required env vars with placeholder values
6. Create `.github/workflows/deploy.yml` with:
   - Trigger: push to `main` branch
   - Steps: `supabase db push`, `supabase functions deploy --all`
   - Secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_ID`
7. Verify RLS is active: run `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'` — all tables must show `t`
8. Verify `provision_new_tenant` function executes without error in Supabase SQL editor

### Acceptance Criteria
- [ ] `supabase db push` completes with zero errors
- [ ] All 10 tables exist with RLS enabled (verified via SQL query)
- [ ] `provision_new_tenant('Demo', 'demo', 'demo@tapatiocloud.mx')` returns a valid UUID
- [ ] `.env.example` documents all required secrets
- [ ] GitHub Actions workflow runs and deploys on push to `main`
- [ ] `supabase/seed.sql` populates one tenant + owner + location + category

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/provisioning.test-plan.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## ALPHA-01-002: Tenant JWT Middleware & RLS Context Injection

**Agent:** Alpha
**Sprint:** 1
**Priority:** P0
**Estimate:** 6 hours
**Dependencies:** ALPHA-01-001

### Context
Multi-tenancy security depends on correctly injecting `app.current_tenant` into every database transaction. This middleware is the security foundation for all Edge Functions. A misconfiguration here breaks data isolation for every tenant.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/middleware/tenantContext.ts`
  - `src/supabase/middleware/auth.ts`
  - `src/types/jwt.ts`
- **API endpoints involved:** All Edge Functions (middleware wraps them)
- **Data schemas:**
  ```typescript
  // Custom JWT claims added during Supabase Auth hook
  interface TapatioJwtClaims {
    sub: string;           // auth.uid()
    tenant_id: string;     // UUID
    role: 'owner' | 'manager' | 'staff';
    location_ids: string[]; // UUIDs of accessible locations
    iat: number;
    exp: number;
  }

  interface TenantContext {
    tenantId: string;
    userId: string;
    role: TapatioJwtClaims['role'];
    locationIds: string[];
  }
  ```
- **External services:** Supabase Auth

### Implementation Steps
1. Implement `src/types/jwt.ts` with `TapatioJwtClaims` and `TenantContext` interfaces
2. Implement `src/supabase/middleware/auth.ts`:
   - Extract Bearer token from `Authorization` header
   - Verify JWT using `supabase.auth.getUser(token)`
   - Extract `tenant_id`, `role`, `location_ids` from JWT app_metadata
   - Throw `401` if token invalid or expired
   - Throw `403` if `tenant_id` claim missing
3. Implement `src/supabase/middleware/tenantContext.ts`:
   - Call `auth.ts` to get `TenantContext`
   - Execute `await supabase.rpc('set_tenant_context', { p_tenant_id: tenantId })`
   - Wrap each Edge Function handler: `withTenantContext(handler)`
4. Create Postgres function `set_tenant_context(p_tenant_id UUID)`:
   ```sql
   CREATE OR REPLACE FUNCTION set_tenant_context(p_tenant_id UUID)
   RETURNS void LANGUAGE plpgsql AS $$
   BEGIN
     PERFORM set_config('app.current_tenant', p_tenant_id::text, true);
   END; $$;
   ```
5. Write unit tests covering: valid JWT, expired JWT, missing tenant_id claim, wrong-tenant access attempt

### Acceptance Criteria
- [ ] Valid JWT with correct `tenant_id` claim → `app.current_tenant` is set before any query
- [ ] Expired JWT → HTTP 401 returned
- [ ] JWT missing `tenant_id` → HTTP 403 returned
- [ ] Cross-tenant query attempt (via direct SQL) → returns 0 rows (RLS blocks it)
- [ ] `withTenantContext` wrapper callable on any Edge Function handler

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/rls_security_audit.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## ALPHA-01-003: Mercado Pago Webhook Handler Edge Function

**Agent:** Alpha
**Sprint:** 1
**Priority:** P0
**Estimate:** 10 hours
**Dependencies:** ALPHA-01-001, ALPHA-01-002

### Context
SPEI and OXXO payments are asynchronous — the customer pays hours after placing the order. The webhook handler is the only mechanism to detect confirmed payments and trigger the kitchen notification flow. Webhook signature verification is mandatory to prevent fraudulent order confirmations.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/mp-webhook/index.ts`
  - `src/lib/mercadopago/verifyWebhook.ts`
  - `src/lib/mercadopago/getPaymentDetails.ts`
  - `src/lib/mercadopago/types.ts`
- **API endpoints involved:**
  - Receives: `POST /functions/v1/mp-webhook` (public, no JWT required)
  - Calls: `GET https://api.mercadopago.com/v1/payments/{id}`
- **Data schemas:**
  ```typescript
  interface MercadoPagoWebhookPayload {
    action: 'payment.created' | 'payment.updated';
    api_version: string;
    data: { id: string };
    date_created: string;
    id: number;
    live_mode: boolean;
    type: 'payment';
    user_id: string;
  }

  interface MercadoPagoPaymentDetail {
    id: number;
    status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
    external_reference: string;   // our order_id
    transaction_amount: number;
    payment_method_id: string;
    date_approved: string | null;
    transaction_details: {
      external_resource_url: string;
      financial_institution: string;
      bank_transfer_id: string;
    } | null;
  }
  ```
- **External services:** Mercado Pago API, Wasender (via internal function call)

### Implementation Steps
1. Implement `src/lib/mercadopago/verifyWebhook.ts`:
   ```typescript
   import { createHmac } from 'node:crypto';
   
   export function verifyMercadoPagoWebhook(
     payload: string,
     xSignature: string,
     xRequestId: string,
     secret: string
   ): boolean {
     const parts = xSignature.split(',');
     const ts = parts.find(p => p.startsWith('ts='))?.split('=')[1] ?? '';
     const v1 = parts.find(p => p.startsWith('v1='))?.split('=')[1] ?? '';
     if (!ts || !v1) return false;
     
     // Replay attack protection: reject if timestamp > 5 minutes old
     const tsDiff = Math.abs(Date.now() - parseInt(ts, 10));
     if (tsDiff > 5 * 60 * 1000) return false;
     
     let dataId: string;
     try {
       dataId = JSON.parse(payload).data?.id ?? '';
     } catch { return false; }
     
     const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
     const computed = createHmac('sha256', secret).update(manifest).digest('hex');
     return computed === v1;
   }
   ```
2. Implement `src/lib/mercadopago/getPaymentDetails.ts` to call `GET /v1/payments/{id}` with Access Token
3. Implement `src/supabase/functions/mp-webhook/index.ts`:
   - Receive POST request (no JWT auth — MP doesn't send JWT)
   - Read raw body as string (do not parse before verification)
   - Call `verifyMercadoPagoWebhook()` — return 400 on failure
   - Parse `payload.data.id`, call `getPaymentDetails()`
   - Look up order by `payment_reference = paymentDetail.external_reference`
   - If `status === 'approved'`:
     - `UPDATE orders SET payment_status='approved', payment_approved_at=NOW() WHERE id=order_id`
     - `UPDATE orders SET status='confirmed' WHERE id=order_id`
     - Enqueue Wasender `order_confirmed` message (call wasender-send function)
     - Insert `billing_usage_events` row: `event_type='order_processed'`
   - If `status === 'rejected'` or `'cancelled'`:
     - `UPDATE orders SET payment_status='rejected'`
   - Return HTTP 200

### Acceptance Criteria
- [ ] Valid signature + approved payment → order status updated to `confirmed`
- [ ] Valid signature + approved payment → WhatsApp confirmation message triggered
- [ ] Tampered payload (signature mismatch) → HTTP 400, order unchanged
- [ ] Replay attack (timestamp > 5 min) → HTTP 400 rejected
- [ ] Duplicate webhook delivery (same payment_id processed twice) → idempotent, no double-sends
- [ ] All errors logged with `console.error({ context, error })` format

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/webhook_verification.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## ALPHA-01-004: Wasender WhatsApp Dispatch Edge Function

**Agent:** Alpha
**Sprint:** 1
**Priority:** P0
**Estimate:** 8 hours
**Dependencies:** ALPHA-01-001, ALPHA-01-002

### Context
WhatsApp messaging is the core delivery mechanism for the product. Every order triggers at minimum one WhatsApp message (kitchen notification). SPEI and OXXO orders trigger additional payment instruction messages. This function is the single dispatch point for all WhatsApp sends.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/wasender-send/index.ts`
  - `src/lib/wasender/client.ts`
  - `src/lib/wasender/templates.ts`
  - `src/lib/wasender/types.ts`
- **API endpoints involved:**
  - Internal: `POST /functions/v1/wasender-send`
  - External: `POST https://www.wasenderapi.com/api/send-message`
- **Data schemas:**
  ```typescript
  type WhatsAppTemplateId =
    | 'order_received'
    | 'payment_pending_spei'
    | 'payment_pending_oxxo'
    | 'order_confirmed'
    | 'order_ready'
    | 'payment_rejected';

  interface SendWhatsAppRequest {
    template: WhatsAppTemplateId;
    to: string;                    // E.164: "+521XXXXXXXXXX"
    sessionApiKey: string;         // Wasender session key for location
    variables: Record<string, string>;
  }

  interface WasenderApiResponse {
    success: boolean;
    message_id?: string;
    timestamp?: number;
    error?: string;
  }
  ```
- **External services:** Wasender API

### Implementation Steps
1. Implement `src/lib/wasender/types.ts` with all interfaces above
2. Implement `src/lib/wasender/templates.ts` with all 5 template message bodies in formal Mexican Spanish (usted form for customer messages, tú for internal kitchen):
   - `order_received`: "🍽️ *Nuevo pedido #{{order_id}}*\n{{items_summary}}\n\n*Total: ${{total_mxn}} MXN*"
   - `payment_pending_spei`: "Hola, {{customer_name}}. Su pedido #{{order_id}} está en espera de pago.\n\nRealice su transferencia SPEI a:\n*CLABE:* {{clabe}}\n*Banco:* STP\n*Monto:* ${{amount_mxn}} MXN\n\nSu pedido se confirmará automáticamente al recibir el pago."
   - `payment_pending_oxxo`: "Hola, {{customer_name}}. Pague su pedido #{{order_id}} en cualquier OXXO.\n\n*Referencia:* {{oxxo_reference}}\n*Monto:* ${{amount_mxn}} MXN\n*Válido hasta:* {{expiry_date}}\n\nPresentar este número en caja."
   - `order_confirmed`: "✅ Hola, {{customer_name}}. Su pedido #{{order_id}} ha sido confirmado.\n\nTiempo estimado de entrega: {{eta_minutes}} minutos.\n\n¡Gracias por su compra!"
   - `order_ready`: "🎉 {{customer_name}}, tu pedido está listo para recoger en {{location_name}}. ¡Te esperamos!"
3. Implement `src/lib/wasender/client.ts` with `sendMessage()` function:
   - Construct correct payload for Wasender API
   - Retry once on 429 (rate limit) with 1-second delay
   - On any error: log full context, throw typed error
4. Implement `src/supabase/functions/wasender-send/index.ts`:
   - Verify request comes from internal (check `Authorization: Bearer SERVICE_ROLE_KEY`)
   - Validate `SendWhatsAppRequest` payload with Zod schema
   - Interpolate template variables into message body
   - Call Wasender API
   - On success: insert `billing_usage_events` row `event_type='whatsapp_sent'`
   - Update `orders.whatsapp_sent_at = NOW()` for `order_received` template
   - Return `{ success: true, message_id }`

### Acceptance Criteria
- [ ] All 5 templates render correctly with variable substitution
- [ ] Message sent to Wasender API with correct `Authorization: Bearer` header
- [ ] `billing_usage_events` row inserted on every successful send
- [ ] `orders.whatsapp_sent_at` updated when `order_received` template sent
- [ ] Rate limited (429) requests retried once with 1-second delay
- [ ] Invalid payload rejected with HTTP 422 and descriptive error

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/performance_whatsapp_queue.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## ALPHA-01-005: Order Creation & Payment Initiation Edge Function

**Agent:** Alpha
**Sprint:** 1
**Priority:** P0
**Estimate:** 12 hours
**Dependencies:** ALPHA-01-001, ALPHA-01-003, ALPHA-01-004

### Context
The order creation endpoint is the most critical API endpoint in the system — it ties together catalog data, payment initiation (MP API), and WhatsApp dispatch. Every checkout flow ends here.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/create-order/index.ts`
  - `src/lib/mercadopago/createSpeiPayment.ts`
  - `src/lib/mercadopago/createOxxoPayment.ts`
  - `src/lib/mercadopago/types.ts`
  - `src/types/order.ts`
- **API endpoints involved:**
  - `POST /functions/v1/create-order` (public, no JWT — customer-facing)
  - `POST https://api.mercadopago.com/v1/payments` (SPEI and OXXO)
- **Data schemas:**
  ```typescript
  interface CreateOrderRequest {
    tenant_slug: string;
    location_id: string;
    customer_name: string;
    customer_phone: string;       // +521XXXXXXXXXX
    customer_email?: string;
    delivery_address?: string;
    notes?: string;
    payment_method: 'spei' | 'oxxo' | 'cash' | 'bank_transfer';
    items: Array<{
      product_id: string;
      quantity: number;
      modifier_option_ids: string[];
      notes?: string;
    }>;
  }

  interface CreateOrderResponse {
    order_id: string;
    order_number: number;
    total_mxn: number;
    payment_method: string;
    payment_reference?: string;   // CLABE or OXXO ref
    payment_detail_url?: string;  // MP external_resource_url
    oxxo_expiry?: string;         // ISO 8601
  }
  ```
- **External services:** Mercado Pago API, Wasender (via wasender-send function)

### Implementation Steps
1. Implement Zod schema for `CreateOrderRequest` with full validation
2. Look up `tenant_id` from `tenant_slug`, verify location belongs to tenant
3. Validate all `product_id`s exist and are active, compute prices server-side (don't trust client prices)
4. Validate all `modifier_option_id`s belong to the correct products
5. Compute totals: `subtotal = SUM(product.base_price * qty + modifier_deltas * qty)`, `total = subtotal + delivery_fee`
6. Create DB transaction:
   - Insert `orders` row with `status='pending'`, `payment_status='pending'`
   - Insert `order_items` rows (snapshot product name + price)
   - Insert `order_item_modifiers` rows (snapshot modifier names + prices)
7. Based on `payment_method`:
   - `'spei'`: call `createSpeiPayment()` → store CLABE in `payment_reference` → set `payment_status='pending'` → trigger `payment_pending_spei` WhatsApp
   - `'oxxo'`: call `createOxxoPayment()` → store barcode in `payment_reference` → set `payment_status='pending'` → trigger `payment_pending_oxxo` WhatsApp → set expiry 48h
   - `'cash'` or `'bank_transfer'`: set `payment_status='pending_verification'` → no MP API call
8. Send kitchen notification (kitchen's WhatsApp number): trigger `order_received` WhatsApp
9. Return `CreateOrderResponse`

### Acceptance Criteria
- [ ] SPEI order: CLABE stored, `payment_pending_spei` WhatsApp sent to customer, `order_received` WhatsApp sent to kitchen
- [ ] OXXO order: barcode reference stored, `payment_pending_oxxo` WhatsApp sent, expiry set 48h from now
- [ ] Cash order: order created with `pending_verification` status, no MP API call made
- [ ] Product price computed server-side — client-sent price is ignored
- [ ] Invalid product_id → HTTP 422 with descriptive error
- [ ] Inactive product → HTTP 422 with descriptive error
- [ ] Required modifier group not satisfied → HTTP 422

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## AGENT BETA — Frontend / UX

---

## BETA-01-001: Project Setup & Design System Foundation

**Agent:** Beta
**Sprint:** 1
**Priority:** P0
**Estimate:** 6 hours
**Dependencies:** None

### Context
All frontend UI tickets depend on a shared design system with consistent tokens, components, and routing. This ticket establishes the Vite + React + TypeScript foundation with the Mexican-market design language.

### Technical Specification
- **Files to create/modify:**
  - `package.json`
  - `vite.config.ts`
  - `tsconfig.json`
  - `src/index.css` (design tokens + global styles)
  - `src/app.tsx`
  - `src/components/ui/Button.tsx`
  - `src/components/ui/Card.tsx`
  - `src/components/ui/Badge.tsx`
  - `src/components/ui/Spinner.tsx`
  - `src/components/ui/Input.tsx`
- **API endpoints involved:** None
- **Data schemas:** N/A
- **External services:** None

### Implementation Steps
1. Initialize project: `npx -y create-vite@latest ./ --template react-ts`
2. Install dependencies: `react-router-dom`, `@supabase/supabase-js`, `zod`, `@tanstack/react-query`
3. Configure `tsconfig.json`: `"strict": true`, path alias `@/` → `src/`
4. Define CSS custom properties in `src/index.css`:
   - Color palette: warm Mexican-inspired (terracotta `#C84B31`, gold `#F5A623`, cream `#FFF8F0`, text `#1A1A1A`)
   - Typography: import Inter + Outfit from Google Fonts
   - Spacing scale: 4px base
   - Border radius: 8px base
   - Shadows: 3 levels (sm, md, lg)
5. Create reusable base components: `Button` (primary/secondary/ghost variants), `Card`, `Badge` (status colors), `Spinner`, `Input` (with error state)
6. Configure React Router with routes: `/[slug]` (storefront), `/[slug]/admin` (dashboard), `/[slug]/admin/menu` (menu builder)
7. Configure `@tanstack/react-query` QueryClient with global error handler

### Acceptance Criteria
- [ ] `npm run dev` starts without errors
- [ ] `tsc --noEmit` passes with zero errors
- [ ] All 5 base UI components render in isolation with correct styling
- [ ] Routing resolves `/demo`, `/demo/admin`, `/demo/admin/menu` without 404
- [ ] Google Fonts loaded; no system fallback fonts visible
- [ ] Design tokens applied globally via CSS custom properties

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## BETA-01-002: Customer Storefront — Menu & Product Catalog

**Agent:** Beta
**Sprint:** 1
**Priority:** P0
**Estimate:** 14 hours
**Dependencies:** BETA-01-001, ALPHA-01-001

### Context
The customer-facing storefront is the primary revenue-generating surface. It must render the nested category tree, product cards, and modifier selection UI. This is the feature most customers interact with on every order.

### Technical Specification
- **Files to create/modify:**
  - `src/app/[slug]/page.tsx` (storefront entry)
  - `src/components/storefront/CategoryNav.tsx`
  - `src/components/storefront/ProductGrid.tsx`
  - `src/components/storefront/ProductCard.tsx`
  - `src/components/storefront/ProductModal.tsx`
  - `src/components/storefront/ModifierGroup.tsx`
  - `src/components/storefront/CartDrawer.tsx`
  - `src/hooks/useCart.ts`
  - `src/hooks/useCatalog.ts`
- **API endpoints involved:**
  - `GET /rest/v1/tenants?slug=eq.{slug}` (via Supabase client)
  - `GET /rest/v1/categories?tenant_id=eq.{id}&is_active=eq.true`
  - `GET /rest/v1/products?category_id=eq.{id}&is_active=eq.true`
- **Data schemas:**
  ```typescript
  interface CartItem {
    product_id: string;
    product_name: string;
    quantity: number;
    unit_price_mxn: number;
    modifier_options: Array<{
      id: string;
      name: string;
      price_delta: number;
    }>;
    notes?: string;
  }

  interface CartState {
    items: CartItem[];
    total_mxn: number;
    item_count: number;
  }
  ```
- **External services:** Supabase (read-only, anon key)

### Implementation Steps
1. Implement `useCatalog` hook: fetch tenant by slug, then categories tree (recursive parent_id grouping), then products per visible category. Cache with React Query (staleTime: 60s).
2. Implement `CategoryNav`: sticky horizontal scrollable tabs showing top-level categories. Click scrolls to category section or filters product grid.
3. Implement `ProductCard`: image, name, description (truncated), base price in MXN. "Agregar" button opens `ProductModal`.
4. Implement `ProductModal`:
   - Shows product image, full description, base price
   - Renders `ModifierGroup` for each modifier group
   - Shows running total (base + selected modifier deltas × quantity)
   - Quantity selector (1–99)
   - "Agregar al carrito" button validates required groups are satisfied
5. Implement `ModifierGroup`:
   - Single type: radio button group
   - Multi type: checkbox group with min/max enforcement
   - Required groups show "(requerido)" label
   - Price delta shown next to each option: "+$15 MXN"
6. Implement `useCart` hook with localStorage persistence:
   - `addItem`, `removeItem`, `updateQuantity`, `clearCart`
   - Computes `total_mxn` reactively
7. Implement `CartDrawer`: slide-in panel with item list, quantity controls, item-level notes, total, "Continuar" CTA
8. Header: tenant logo, name, cart icon with item count badge

### Acceptance Criteria
- [ ] Nested categories render correctly (top-level tabs → subcategory sections)
- [ ] Single-select modifier: only one option selectable at a time
- [ ] Multi-select modifier: enforces min/max selections; shows error if violated on "Agregar" click
- [ ] Required modifier group: "Agregar al carrito" disabled until satisfied
- [ ] Cart persists across page reload (localStorage)
- [ ] Total updates reactively when modifiers are selected/deselected
- [ ] Out-of-stock products (`stock_qty === 0`) shown as disabled/grayed

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## BETA-01-003: Customer Checkout Flow — Details, Payment & Confirmation

**Agent:** Beta
**Sprint:** 1
**Priority:** P0
**Estimate:** 10 hours
**Dependencies:** BETA-01-002, ALPHA-01-005

### Context
The checkout flow converts a filled cart into a confirmed order. The UX at this step is critical — excessive friction causes cart abandonment. The flow must handle all 4 payment methods and render appropriate instructions for async payment methods (SPEI/OXXO).

### Technical Specification
- **Files to create/modify:**
  - `src/app/[slug]/checkout/page.tsx`
  - `src/components/checkout/CustomerDetailsForm.tsx`
  - `src/components/checkout/PaymentMethodSelector.tsx`
  - `src/components/checkout/OrderSummary.tsx`
  - `src/components/checkout/ConfirmationScreen.tsx`
  - `src/components/checkout/SpeiInstructions.tsx`
  - `src/components/checkout/OxxoInstructions.tsx`
  - `src/hooks/useCheckout.ts`
- **API endpoints involved:**
  - `POST /functions/v1/create-order`
- **Data schemas:**
  ```typescript
  type CheckoutStep = 'details' | 'payment' | 'confirming' | 'confirmed' | 'error';

  interface CheckoutState {
    step: CheckoutStep;
    customer_name: string;
    customer_phone: string;
    customer_email?: string;
    delivery_address?: string;
    notes?: string;
    payment_method: 'spei' | 'oxxo' | 'cash' | 'bank_transfer';
    order_result?: CreateOrderResponse;
    error?: string;
  }
  ```
- **External services:** None (calls Edge Function)

### Implementation Steps
1. Implement multi-step checkout state machine in `useCheckout.ts`
2. **Step 1 - CustomerDetailsForm:**
   - Fields: nombre completo (required), teléfono (+52, required, validated), email (optional), dirección (optional), notas (optional)
   - All labels and placeholders in es-MX Spanish
   - Phone field: auto-format as (XXX) XXX-XXXX with +52 prefix shown
3. **Step 2 - PaymentMethodSelector:**
   - 4 options displayed as selectable cards with icons:
     - 💳 Tarjeta (Card) — "Pago en línea"
     - 🏦 SPEI — "Transferencia interbancaria"
     - 🏪 OXXO — "Pago en tienda"
     - 💵 Efectivo — "Pago al entregar"
   - Show estimated processing time per method
4. **OrderSummary**: read-only cart summary with item breakdown and total
5. **"Realizar pedido" button**: calls `POST /functions/v1/create-order`, shows spinner during request
6. **ConfirmationScreen** (based on payment_method):
   - SPEI: renders `SpeiInstructions` with CLABE, bank name, amount
   - OXXO: renders `OxxoInstructions` with reference number, barcode image, expiry date
   - Cash/Transfer: shows "¡Pedido recibido! Nuestro equipo lo atenderá pronto."
   - All screens show order number prominently
7. WhatsApp CTA button at bottom: `wa.me/` deep link pre-filled with order summary text

### Acceptance Criteria
- [ ] All 4 payment method screens render with correct instructions
- [ ] SPEI screen shows CLABE from API response
- [ ] OXXO screen shows reference number and expiry date
- [ ] Phone validation rejects non-Mexican numbers
- [ ] Spinner shown during API call; button disabled to prevent double-submit
- [ ] Error screen shown with retry option if API call fails
- [ ] WhatsApp CTA button present on all confirmation screens

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` file exists and is complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## BETA-01-004: Admin Dashboard — Order Queue & Management

**Agent:** Beta
**Sprint:** 1
**Priority:** P1
**Estimate:** 12 hours
**Dependencies:** BETA-01-001, ALPHA-01-002

### Context
Restaurant operators manage their order queue via this dashboard. Real-time updates are essential — a new order from a customer must appear on the kitchen screen within seconds without manual refresh.

### Technical Specification
- **Files to create/modify:**
  - `src/app/[slug]/admin/page.tsx`
  - `src/components/admin/OrderQueue.tsx`
  - `src/components/admin/OrderCard.tsx`
  - `src/components/admin/OrderDetailModal.tsx`
  - `src/components/admin/PaymentVerificationModal.tsx`
  - `src/components/admin/StatusBadge.tsx`
  - `src/hooks/useOrders.ts`
  - `src/hooks/useOrderRealtime.ts`
- **API endpoints involved:**
  - `GET /rest/v1/orders` (with filters)
  - `PATCH /rest/v1/orders?id=eq.{id}` (status updates)
  - Supabase Realtime subscription on `orders` table
- **Data schemas:**
  ```typescript
  type OrderFilter = 'all' | 'pending' | 'confirmed' | 'preparing' | 'ready' | 'delivered' | 'cancelled';

  interface OrderUpdatePayload {
    status?: OrderStatus;
    payment_status?: PaymentStatus;
    cancellation_reason?: string;
  }
  ```
- **External services:** Supabase Realtime

### Implementation Steps
1. Implement `useOrderRealtime.ts`: subscribe to Supabase Realtime channel `orders:tenant_id=eq.{tenantId}`, update React Query cache on INSERT/UPDATE events
2. Implement `useOrders.ts`: fetch orders with pagination (20/page), filter by status, sort by `created_at DESC`
3. Implement tabbed `OrderQueue`: filter tabs (Todos, Pendientes, En Preparación, Listos)
4. Implement `OrderCard`: compact view with order #, customer name, time elapsed, total, status badge, payment status badge. Click opens `OrderDetailModal`
5. Implement `OrderDetailModal`: full order detail (items + modifiers, customer info, payment method/reference). Action buttons:
   - "Confirmar" (pending → confirmed)
   - "En Preparación" (confirmed → preparing)
   - "Listo" (preparing → ready)
   - "Cancelar" (opens cancellation reason field)
6. Implement `PaymentVerificationModal` (shown for `payment_status='pending_verification'`):
   - Shows payment proof image (from `payment_proof_url`)
   - "Confirmar Pago" → updates `payment_status='approved'`, triggers `order_confirmed` WhatsApp via Edge Function
   - "Rechazar Pago" → updates `payment_status='rejected'`, triggers rejection WhatsApp
7. Display order elapsed time in minutes with color coding: green (<15min), yellow (15–30min), red (>30min)
8. Play notification sound on new order INSERT via Realtime (use Web Audio API, not external library)

### Acceptance Criteria
- [ ] New order appears in queue within 3 seconds of creation (Realtime)
- [ ] Status update reflected immediately after button click (optimistic update)
- [ ] Filter tabs correctly show only orders of that status
- [ ] Payment verification modal shows proof image and triggers WhatsApp on confirm
- [ ] Elapsed time badge updates every minute
- [ ] Notification sound plays on new order (with browser audio permission)
- [ ] Admin access requires authenticated session (redirect to login if unauthenticated)

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` stub updated with admin flow
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## BETA-01-005: Admin Dashboard — Menu Builder UI

**Agent:** Beta
**Sprint:** 1
**Priority:** P1
**Estimate:** 14 hours
**Dependencies:** BETA-01-001, ALPHA-01-002

### Context
Tenant admins configure their entire menu through this UI. It must support CRUD for categories (with nesting), products, and modifier groups/options. This is the highest surface-area admin feature.

### Technical Specification
- **Files to create/modify:**
  - `src/app/[slug]/admin/menu/page.tsx`
  - `src/components/admin/menu/CategoryTree.tsx`
  - `src/components/admin/menu/ProductList.tsx`
  - `src/components/admin/menu/ProductForm.tsx`
  - `src/components/admin/menu/ModifierGroupForm.tsx`
  - `src/components/admin/menu/CategoryForm.tsx`
  - `src/hooks/useMenuBuilder.ts`
- **API endpoints involved:**
  - CRUD on `/rest/v1/categories`, `/rest/v1/products`, `/rest/v1/modifier_groups`, `/rest/v1/modifier_options`
  - `POST /storage/v1/object/product-images/{tenant_id}/{filename}` (Supabase Storage)
- **Data schemas:**
  ```typescript
  interface ProductFormData {
    name: string;
    description?: string;
    base_price: number;
    original_price?: number;
    category_id: string;
    sku?: string;
    stock_qty?: number;
    image: File | null;
    is_active: boolean;
    modifier_groups: ModifierGroupFormData[];
  }

  interface ModifierGroupFormData {
    name: string;
    type: 'single' | 'multi';
    is_required: boolean;
    min_selections: number;
    max_selections: number;
    options: Array<{ name: string; price_delta: number; is_default: boolean }>;
  }
  ```
- **External services:** Supabase Storage

### Implementation Steps
1. Implement `useMenuBuilder` hook: CRUD operations for all menu entities, React Query mutations with optimistic updates
2. Implement `CategoryTree`: tree view of nested categories (up to 3 levels). Drag handles for reordering (`sort_order` update). "+ Subcategoría" button on hover. Toggle `is_active` inline.
3. Implement `ProductList`: grid of ProductCards for selected category. Sort by `sort_order`. Toggle `is_active` inline. "Nuevo producto" opens `ProductForm`.
4. Implement `ProductForm` (drawer/modal):
   - Image upload with preview (drag & drop + click); upload to Supabase Storage
   - All product fields with correct input types (price as currency input, stock as integer or "Sin límite" toggle)
   - `ModifierGroupForm` inline: add/remove groups, reorder with drag handles
   - Within each group: add/remove options, set price delta, mark as default
   - Form validation via Zod before submit
5. Implement `CategoryForm`: name, parent category selector, image upload, location selector, `is_active` toggle
6. Implement bulk import via CSV upload with column mapping UI

### Acceptance Criteria
- [ ] Create product with modifiers: appears immediately in product list (optimistic update)
- [ ] Drag-and-drop reorder updates `sort_order` in DB
- [ ] Image upload to Supabase Storage; `image_url` stored on product
- [ ] Single modifier group: radio buttons preview shown in form
- [ ] Multi modifier group: checkboxes preview shown; min/max validation
- [ ] Required group toggle shows visual indicator
- [ ] Category nesting: can create category under existing category (max 3 levels enforced)
- [ ] Toggle product `is_active` → immediately grays out in storefront (cache invalidation)

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` stub includes menu builder smoke test
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## AGENT GAMMA — SDET / Quality

---

## GAMMA-01-001: RLS Security Audit Test Suite

**Agent:** Gamma
**Sprint:** 1
**Priority:** P0
**Estimate:** 10 hours
**Dependencies:** ALPHA-01-001, ALPHA-01-002

### Context
Multi-tenant data isolation is the top security requirement. A single RLS misconfiguration could allow Tenant A to read or write Tenant B's orders, products, or customer data. This audit must prove complete isolation before any production deployment.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/security/rls_audit.test.ts`
  - `src/tests/security/helpers/tenantFactory.ts`
  - `src/tests/security/helpers/jwtFactory.ts`
  - `docs/testing/rls_security_audit.md`
- **API endpoints involved:** Direct Supabase client queries (bypassing Edge Functions)
- **Data schemas:**
  ```typescript
  interface AuditTestCase {
    description: string;
    attackerTenantId: string;
    victimTenantId: string;
    table: string;
    operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
    expectedRowCount: number;    // Always 0 for cross-tenant attacks
  }
  ```
- **External services:** Supabase (test instance)

### Implementation Steps
1. Implement `tenantFactory.ts`: creates two isolated test tenants (Tenant A "attacker", Tenant B "victim") with seed data (products, orders, etc.) using the service role key
2. Implement `jwtFactory.ts`: generates mock JWTs with specific `tenant_id` claims for each test tenant
3. Write test suite covering every table × every operation:
   - For each of 10 tables: SELECT, INSERT, UPDATE, DELETE with attacker's JWT targeting victim's `tenant_id`
   - All cross-tenant operations MUST return 0 rows or throw permission error
4. Test: direct SQL with `SET app.current_tenant = [victim_id]` injected directly (simulating middleware bypass attempt) — must still be blocked at Postgres level
5. Test: unauthenticated request (no JWT) → must return HTTP 401
6. Test: valid JWT but `tenant_id` claim does not exist → must return HTTP 403
7. Test: `provision_new_tenant()` with duplicate slug → must fail with constraint violation
8. Run database advisor: `supabase db lint` — must pass with zero warnings
9. Write `docs/testing/rls_security_audit.md` with full test plan (see required format below)

### Acceptance Criteria
- [ ] 40+ individual test cases covering all 10 tables × 4 operations
- [ ] Zero cross-tenant data leaks in any test case
- [ ] Unauthenticated requests blocked at API layer (HTTP 401)
- [ ] JWT without `tenant_id` claim blocked (HTTP 403)
- [ ] `supabase db lint` returns zero policy warnings
- [ ] Test suite runs in CI pipeline (< 2 minutes total execution time)

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/rls_security_audit.md` complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## GAMMA-01-002: Checkout Flow Playwright E2E Test Suite

**Agent:** Gamma
**Sprint:** 1
**Priority:** P1
**Estimate:** 12 hours
**Dependencies:** BETA-01-003, ALPHA-01-005

### Context
The checkout flow is the most complex user journey and involves multiple systems (Supabase, Mercado Pago, Wasender). Automated E2E tests are the only reliable way to catch regressions across this multi-system boundary without manual testing on every PR.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/e2e/checkout_oxxo.spec.ts`
  - `src/tests/e2e/checkout_spei.spec.ts`
  - `src/tests/e2e/checkout_cash.spec.ts`
  - `src/tests/e2e/helpers/mockMercadoPago.ts`
  - `src/tests/e2e/helpers/mockWasender.ts`
  - `playwright.config.ts`
  - `docs/testing/checkout_flow_e2e.md`
- **API endpoints involved:** Full storefront + API flow
- **Data schemas:** Playwright `Page` API
- **External services:** Mock MP and Wasender (MSW or similar)

### Implementation Steps
1. Install and configure Playwright: `npx playwright install --with-deps chromium`
2. Configure `playwright.config.ts`: baseURL, timeouts, screenshot on failure, HTML reporter
3. Implement `mockMercadoPago.ts`: intercepts `https://api.mercadopago.com/v1/payments` calls and returns fixture responses (SPEI: `{status:'pending', transaction_details:{bank_transfer_id:'646180...', financial_institution:'STP'}}`, OXXO: `{status:'pending', barcode:{content:'1234567890123456'}, date_of_expiration:'...'}`)
4. Implement `mockWasender.ts`: intercepts Wasender API calls, records sent messages
5. Implement `checkout_oxxo.spec.ts`:
   ```
   1. Navigate to /demo
   2. Verify category nav renders
   3. Click first product → verify modal opens
   4. Select required modifier
   5. Click "Agregar al carrito"
   6. Verify cart badge count = 1
   7. Open cart → click "Continuar"
   8. Fill customer details form (nombre, teléfono, email)
   9. Select OXXO payment method
   10. Click "Realizar pedido"
   11. Verify confirmation screen shows OXXO reference
   12. Verify OXXO expiry date displayed
   13. Verify WhatsApp CTA button present
   14. Assert mockWasender received 'payment_pending_oxxo' message for customer
   15. Assert mockWasender received 'order_received' message for kitchen
   ```
6. Implement `checkout_spei.spec.ts` with equivalent SPEI flow
7. Implement `checkout_cash.spec.ts` for cash payment (no MP API call)
8. Configure Playwright to run in CI (GitHub Actions matrix: chromium, firefox)

### Acceptance Criteria
- [ ] OXXO E2E: full flow from landing to OXXO confirmation screen passes
- [ ] SPEI E2E: CLABE displayed on confirmation screen
- [ ] Cash E2E: no MP API call made (interceptor not triggered)
- [ ] Tests run headlessly in CI in < 3 minutes
- [ ] Screenshots captured on failure
- [ ] Mock Wasender receives correct message templates in correct order

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/checkout_flow_e2e.md` complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## GAMMA-01-003: Webhook Verification Test Suite

**Agent:** Gamma
**Sprint:** 1
**Priority:** P0
**Estimate:** 8 hours
**Dependencies:** ALPHA-01-003

### Context
The Mercado Pago webhook handler processes financial payment confirmations. A bug in signature verification could allow fraudsters to mark orders as paid without making payment. Exhaustive testing of the verification logic is a critical security requirement.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/unit/verifyWebhook.test.ts`
  - `src/tests/integration/mpWebhookHandler.test.ts`
  - `docs/testing/webhook_verification.md`
- **API endpoints involved:** `POST /functions/v1/mp-webhook`
- **Data schemas:**
  ```typescript
  interface WebhookTestVector {
    description: string;
    payload: string;
    xSignature: string;
    xRequestId: string;
    secret: string;
    expectedResult: boolean;
  }
  ```
- **External services:** Supabase test instance

### Implementation Steps
1. Generate 10 test vectors in `verifyWebhook.test.ts`:
   - ✅ Valid signature, current timestamp → passes
   - ❌ Correct HMAC but `ts` is 6 minutes old → fails (replay attack)
   - ❌ `ts` is in the future by > 5 min → fails
   - ❌ Payload body tampered (extra whitespace) → fails
   - ❌ `v1` value truncated by 1 character → fails
   - ❌ Wrong secret used → fails
   - ❌ Missing `ts` field in `x-signature` → fails
   - ❌ Missing `v1` field in `x-signature` → fails
   - ❌ Empty `x-signature` → fails
   - ✅ Valid signature, `data.id` contains special characters → passes
2. Integration test `mpWebhookHandler.test.ts`:
   - Seed: order with `payment_reference='test_payment_123'`, `status='pending'`
   - POST valid webhook: `{data:{id:'test_payment_123'}, action:'payment.updated'}` with correct signature
   - Mock `GET /v1/payments/test_payment_123` → `{status:'approved'}`
   - Assert: order `payment_status='approved'`, `status='confirmed'`
   - Assert: Wasender mock received `order_confirmed` message
   - POST same webhook again (duplicate) → idempotent: no duplicate WhatsApp send
3. Write `docs/testing/webhook_verification.md`

### Acceptance Criteria
- [ ] All 10 HMAC test vectors pass/fail as expected
- [ ] Integration test: valid webhook → order approved + WhatsApp sent
- [ ] Integration test: duplicate webhook → idempotent (no double-send)
- [ ] Tampered payload → HTTP 400, order unchanged
- [ ] Replay attack → HTTP 400 rejected
- [ ] All test assertions use `expect.assertions(N)` to prevent false positives

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/webhook_verification.md` complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## GAMMA-01-004: Performance & Load Testing — WhatsApp Queue

**Agent:** Gamma
**Sprint:** 1
**Priority:** P1
**Estimate:** 8 hours
**Dependencies:** ALPHA-01-004, ALPHA-01-005

### Context
A restaurant promotion can generate 100+ simultaneous orders. The system must handle burst traffic and guarantee every customer receives their WhatsApp notification within 30 seconds.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/performance/whatsapp_queue.load.ts` (k6 script)
  - `src/tests/performance/fixtures/bulk_orders.json`
  - `docs/testing/performance_whatsapp_queue.md`
- **API endpoints involved:**
  - `POST /functions/v1/create-order` (100 concurrent requests)
  - `POST https://www.wasenderapi.com/api/send-message` (mocked)
- **Data schemas:** k6 `http.post()` options
- **External services:** k6 (load testing tool)

### Implementation Steps
1. Install k6: documented in README as dev dependency (run via Docker or binary)
2. Implement `whatsapp_queue.load.ts`:
   ```javascript
   import http from 'k6/http';
   import { check, sleep } from 'k6';

   export const options = {
     vus: 100,               // 100 virtual users
     duration: '30s',        // 100 orders in 30 seconds
     thresholds: {
       http_req_duration: ['p(95)<5000'],  // 95% of requests < 5s
       http_req_failed: ['rate<0.01'],     // < 1% failure rate
     },
   };

   export default function () {
     const payload = JSON.stringify(/* createOrderRequest fixture */);
     const res = http.post(`${__ENV.BASE_URL}/functions/v1/create-order`, payload, {
       headers: { 'Content-Type': 'application/json' },
     });
     check(res, { 'order created': (r) => r.status === 200 });
     sleep(0);  // 0 = immediate next iteration
   }
   ```
3. Generate 100 unique order fixtures in `bulk_orders.json` with different customer phone numbers
4. Implement a `whatsapp_sent_at` verifier script: after load test, query DB to confirm all 100 orders have `whatsapp_sent_at IS NOT NULL`
5. Verify for duplicate sends: `SELECT message_id, COUNT(*) FROM billing_usage_events GROUP BY message_id HAVING COUNT(*) > 1` — must return 0 rows
6. Document baseline metrics in `performance_whatsapp_queue.md`

### Acceptance Criteria
- [ ] 100 concurrent `create-order` requests → 0 failures
- [ ] All 100 orders have `whatsapp_sent_at` set within 30 seconds
- [ ] Zero duplicate WhatsApp messages (deduplication verified in DB)
- [ ] 95th percentile response time for `create-order` < 5 seconds
- [ ] Wasender rate limiting handled: no 429 errors escalated to order failure
- [ ] k6 HTML report generated and saved to `docs/testing/performance_report.html`

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/performance_whatsapp_queue.md` complete
- [ ] PR description includes before/after screenshots (for UI tickets)

---

## GAMMA-01-005: Tenant Provisioning Test Suite

**Agent:** Gamma
**Sprint:** 1
**Priority:** P1
**Estimate:** 6 hours
**Dependencies:** ALPHA-01-001, ALPHA-01-002

### Context
Every new customer triggers `provision_new_tenant()`. If this function has bugs, new tenants start in a broken state with missing data, incorrect RLS, or contaminated data from other tenants. Automated provisioning tests prevent onboarding failures.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/integration/provisioning.test.ts`
  - `docs/testing/provisioning.md`
- **API endpoints involved:** Direct Supabase RPC call to `provision_new_tenant`
- **Data schemas:**
  ```typescript
  interface ProvisioningTestResult {
    tenant_id: string;
    has_owner_user: boolean;
    has_default_location: boolean;
    has_starter_category: boolean;
    rls_blocks_cross_tenant: boolean;
    no_foreign_data_visible: boolean;
  }
  ```
- **External services:** Supabase test instance

### Implementation Steps
1. Test: call `provision_new_tenant('Test Restaurant', 'test-resto', 'owner@test.mx')`:
   - Assert: returns valid UUID
   - Assert: `tenants` row exists with `slug='test-resto'`, `plan_tier='starter'`
   - Assert: `users` row exists with `role='owner'`, `email='owner@test.mx'`
   - Assert: `locations` row exists with `timezone='America/Mexico_City'`
   - Assert: `categories` row exists with `name='Menú Principal'`, `parent_id IS NULL`
2. Test: duplicate slug → must throw exception (no partial insert)
3. Test: invalid email format → must throw exception, no tenant created
4. Test: invalid slug format (spaces, uppercase) → must throw exception
5. Test: new tenant RLS isolation → create tenant A and tenant B, confirm each can only see their own rows
6. Test: new tenant sees zero foreign orders → query `orders` table as new tenant → returns 0 rows even though other tenants have orders
7. Cleanup: delete both test tenants after each test (CASCADE deletes all child rows)

### Acceptance Criteria
- [ ] `provision_new_tenant` creates exactly 1 tenant + 1 user + 1 location + 1 category
- [ ] Duplicate slug throws exception with no partial data created
- [ ] Invalid inputs throw exceptions before any INSERT executes
- [ ] New tenant sees zero rows from any other tenant's tables
- [ ] RLS verified active on all 10 tables for new tenant
- [ ] Test cleanup: no test data remains in DB after test suite completes

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors (`tsc --noEmit`)
- [ ] ESLint passes with zero warnings
- [ ] Unit/integration tests written and passing
- [ ] `/docs/testing/provisioning.md` complete
- [ ] PR description includes before/after screenshots (for UI tickets)
