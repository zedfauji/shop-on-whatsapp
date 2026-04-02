# Sprint 02 — Project Tapatío Cloud
*Start: 2026-04-08 | Duration: 2 weeks*
*Carry-over from Sprint 1: 0 blocked tickets*

---

## SECURITY FIXES (P0 — from Sprint 1 retro)

---

## SEC-02-001: Revoke Direct `set_tenant_context` Access

**Agent:** Alpha
**Sprint:** 2
**Priority:** P0
**Estimate:** 2 hours
**Dependencies:** None

### Context
Carry-over finding from GAMMA-01-001: `set_tenant_context` is GRANTED to `authenticated` role, meaning any authenticated user can call it directly and set arbitrary tenant context, bypassing the middleware. This is a security hole.

### Technical Specification
- **Files to create/modify:**
  - `supabase/migrations/002_security_hardening.sql`

### Implementation Steps
1. Create migration `002_security_hardening.sql`:
   ```sql
   -- Revoke direct access to set_tenant_context from all non-service roles
   REVOKE EXECUTE ON FUNCTION set_tenant_context(UUID) FROM authenticated;
   REVOKE EXECUTE ON FUNCTION set_tenant_context(UUID) FROM anon;
   -- Only service_role (used by Edge Functions via service key) retains access
   GRANT EXECUTE ON FUNCTION set_tenant_context(UUID) TO service_role;
   ```
2. Add `wasender_session_id TEXT` column to `locations` if not present:
   ```sql
   ALTER TABLE locations ADD COLUMN IF NOT EXISTS wasender_session_id TEXT;
   ```
3. Verify: test that authenticated users can no longer call `set_tenant_context` directly

### Acceptance Criteria
- [ ] `REVOKE EXECUTE ON FUNCTION set_tenant_context` from authenticated and anon roles
- [ ] `locations.wasender_session_id` column exists
- [ ] `supabase db push` succeeds

### Definition of Done
- [ ] All AC items checked
- [ ] Migration applies cleanly
- [ ] Existing tests still pass

---

## AGENT ALPHA — Backend / DevOps

---

## ALPHA-02-001: Tenant Onboarding API

**Agent:** Alpha
**Sprint:** 2
**Priority:** P0
**Estimate:** 10 hours
**Dependencies:** SEC-02-001

### Context
No new tenants can sign up without a self-service onboarding API. Currently `provision_new_tenant` can only be called manually. This ticket exposes it as a secured API endpoint with plan selection.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/onboard-tenant/index.ts`
  - `src/lib/stripe/createSubscription.ts` (or Conekta for MX)
  - `src/types/tenant.ts`
- **API endpoints involved:**
  - `POST /functions/v1/onboard-tenant` (public)
- **Data schemas:**
  ```typescript
  interface OnboardTenantRequest {
    restaurant_name: string;
    slug: string;
    owner_email: string;
    owner_password: string;
    plan_tier: 'starter' | 'growth' | 'enterprise';
    phone: string;
  }
  interface OnboardTenantResponse {
    tenant_id: string;
    access_token: string;
    refresh_token: string;
    slug: string;
  }
  ```

### Implementation Steps
1. Validate slug availability: `SELECT COUNT(*) FROM tenants WHERE slug = ?` → 409 if taken
2. Validate slug format: `/^[a-z0-9-]{3,50}$/`
3. Create Supabase Auth user: `supabase.auth.admin.createUser({ email, password, app_metadata: { role: 'owner' } })`
4. Call `provision_new_tenant(name, slug, email)` RPC
5. Update `auth.users.app_metadata` with `{ tenant_id, role: 'owner', location_ids: [locationId] }`
6. Sign in as new user to get access/refresh tokens
7. Return `OnboardTenantResponse`

### Acceptance Criteria
- [ ] Valid registration → tenant + user + location + category created
- [ ] Duplicate slug → 409 with message "Este URL ya está en uso"
- [ ] Invalid slug format → 422
- [ ] Password < 8 chars → 422
- [ ] Returns valid JWT on success

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors
- [ ] ESLint passes with zero warnings
- [ ] Unit tests written and passing
- [ ] `/docs/testing/onboarding_api.test-plan.md` created

---

## ALPHA-02-002: Mercado Pago Checkout Pro

**Agent:** Alpha
**Sprint:** 2
**Priority:** P0
**Estimate:** 12 hours
**Dependencies:** ALPHA-01-005

### Context
Card payments via Checkout Pro are required for full payment coverage. This adds the full Checkout Pro redirect flow and IPN (webhook) handling for card payments.

### Technical Specification
- **Files to create/modify:**
  - `src/lib/mercadopago/createCheckoutPro.ts`
  - `src/supabase/functions/mp-checkout-pro/index.ts`
  - `src/lib/mercadopago/types.ts` (extend)
- **API endpoints involved:**
  - `POST https://api.mercadopago.com/checkout/preferences`
  - `POST /functions/v1/mp-checkout-pro` (creates preference, returns init_point URL)
- **Data schemas:**
  ```typescript
  interface CheckoutProRequest {
    order_id: string;
    tenant_id: string;
    items: Array<{ title: string; quantity: number; unit_price: number; currency_id: 'MXN' }>;
    payer: { email: string; name: string };
    back_urls: { success: string; failure: string; pending: string };
    notification_url: string;
  }
  interface CheckoutProResponse {
    init_point: string;   // redirect URL for customer
    preference_id: string;
  }
  ```

### Implementation Steps
1. Implement `createCheckoutPro()` calling MP Preferences API
2. Create Edge Function `mp-checkout-pro/index.ts`
3. Update `mp-webhook/index.ts` to handle `payment.created` events from card payments
4. Update `create-order/index.ts`: if `payment_method === 'card'`, call `mp-checkout-pro` and return `payment_detail_url` as `init_point`

### Acceptance Criteria
- [ ] `POST /functions/v1/mp-checkout-pro` returns `init_point` URL
- [ ] MP webhook processes approved card payment → order confirmed
- [ ] Failure URL returns order to `error` state
- [ ] Preference expiry set to 24 hours

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors
- [ ] Unit tests written and passing
- [ ] `/docs/testing/checkout_pro.test-plan.md` created

---

## ALPHA-02-003: Image Storage Pipeline

**Agent:** Alpha
**Sprint:** 2
**Priority:** P1
**Estimate:** 8 hours
**Dependencies:** ALPHA-01-001

### Context
Product images are currently uploaded directly to Supabase Storage without optimization. This ticket adds image compression and CDN URL generation.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/compress-image/index.ts`
  - `supabase/migrations/003_storage_buckets.sql`

### Implementation Steps
1. Create `product-images` storage bucket (public) via migration
2. Create `compress-image` Edge Function:
   - Accepts multipart/form-data with `file` field
   - Uses `@cf-wasm/photon` or Deno's built-in image APIs to resize to max 800×800
   - Converts to WebP at 85% quality
   - Uploads compressed file to `product-images/{tenant_id}/{uuid}.webp`
   - Returns `{ url: string, size_bytes: number }`
3. Update `useMenuBuilder.ts` `uploadProductImage()` to call this function

### Acceptance Criteria
- [ ] Image compressed to WebP ≤ 200KB for typical restaurant photos
- [ ] CDN URL returned and stored in `products.image_url`
- [ ] Original files > 5MB rejected with 413

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors
- [ ] `/docs/testing/image_pipeline.test-plan.md` created

---

## ALPHA-02-004: Usage Billing Aggregation Job

**Agent:** Alpha
**Sprint:** 2
**Priority:** P1
**Estimate:** 8 hours
**Dependencies:** ALPHA-01-001

### Context
The `billing_usage_events` table collects events but there is no billing aggregation yet. This scheduled function reads the `tenant_monthly_usage` view and generates invoice records.

### Technical Specification
- **Files to create/modify:**
  - `src/supabase/functions/billing-aggregator/index.ts`
  - `supabase/migrations/004_billing_tables.sql`

### Implementation Steps
1. Add `invoices` table to migration: (id, tenant_id, period_start, period_end, whatsapp_count, order_count, amount_mxn, status TEXT DEFAULT 'draft', created_at)
2. Create `billing-aggregator` Edge Function (scheduled, runs 1st of each month):
   - Query `tenant_monthly_usage` for previous month
   - For each tenant: compute amount (starter: MX$299 base + $1/order over 100 + $0.50/WhatsApp over 500)
   - INSERT into `invoices` if not already exists for that period
3. Configure cron schedule in `supabase/config.toml`

### Acceptance Criteria
- [ ] Invoice record created for each active tenant at month end
- [ ] Duplicate runs are idempotent (no duplicate invoices)
- [ ] `tenant_monthly_usage` view correctly aggregates by tenant + month

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors
- [ ] Unit tests for billing calculation logic
- [ ] `/docs/testing/billing_aggregator.test-plan.md` created

---

## AGENT BETA — Frontend / UX

---

## BETA-02-001: Tenant Onboarding Flow UI

**Agent:** Beta
**Sprint:** 2
**Priority:** P0
**Estimate:** 12 hours
**Dependencies:** ALPHA-02-001

### Context
No UI exists for new restaurant owners to sign up. This is required before any real tenants can onboard.

### Technical Specification
- **Files to create/modify:**
  - `src/pages/OnboardingPage.tsx`
  - `src/components/onboarding/PlanSelector.tsx`
  - `src/components/onboarding/SlugPicker.tsx`
  - `src/components/onboarding/OnboardingWizard.tsx`
  - `src/hooks/useOnboarding.ts`

### Implementation Steps
1. Multi-step wizard: Step 1 (Plan), Step 2 (Restaurant Info + Slug), Step 3 (Account), Step 4 (Success)
2. `SlugPicker`: debounced availability check (300ms) calling `GET /rest/v1/tenants?slug=eq.{slug}&select=id`; shows ✅ available / ❌ taken in real-time
3. `PlanSelector`: 3 plan cards (Starter MX$299/mo, Growth MX$599/mo, Enterprise custom); highlighted recommended plan
4. Submit calls `POST /functions/v1/onboard-tenant`; on success stores JWT, redirects to `/{slug}/admin`
5. Route: `/signup` (add to `app.tsx`)

### Acceptance Criteria
- [ ] Slug availability checked in real-time with debounce
- [ ] Plan selection required before proceeding
- [ ] Success redirects to admin dashboard
- [ ] All text in es-MX Spanish

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors
- [ ] No `any` types

---

## BETA-02-002: Storefront Theme Customization

**Agent:** Beta
**Sprint:** 2
**Priority:** P1
**Estimate:** 10 hours
**Dependencies:** BETA-01-001, ALPHA-01-002

### Context
All storefronts currently use the same color scheme. Tenants need to customize their brand colors, fonts, and logo.

### Technical Specification
- **Files to create/modify:**
  - `src/pages/ThemeEditorPage.tsx`
  - `src/components/admin/ThemeEditor.tsx`
  - `src/hooks/useTheme.ts`
  - `supabase/migrations/005_tenant_theme.sql`

### Implementation Steps
1. Add `theme` JSONB column to `tenants` table:
   ```sql
   ALTER TABLE tenants ADD COLUMN IF NOT EXISTS theme JSONB DEFAULT '{"primary_color":"#C84B31","accent_color":"#F5A623","bg_color":"#FFF8F0","font":"Inter"}';
   ```
2. `ThemeEditor`: color pickers for primary/accent/background, font selector (Inter, Outfit, Poppins, Montserrat), logo upload
3. Live preview: inject theme as CSS variables into preview iframe showing storefront
4. `useTheme`: fetch tenant theme, `updateTheme()` mutation
5. Storefront reads `tenant.theme` and injects CSS variables on load

### Acceptance Criteria
- [ ] Color changes reflected live in preview
- [ ] Theme saved to `tenants.theme` JSONB
- [ ] Storefront applies tenant theme on load
- [ ] Logo uploaded to Supabase Storage

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors

---

## BETA-02-003: Order Tracking Page

**Agent:** Beta
**Sprint:** 2
**Priority:** P1
**Estimate:** 10 hours
**Dependencies:** BETA-01-003, ALPHA-01-005

### Context
Customers have no way to check their order status after checkout. This public page shows real-time status updates via Supabase Realtime.

### Technical Specification
- **Files to create/modify:**
  - `src/pages/OrderTrackingPage.tsx`
  - `src/components/tracking/OrderTimeline.tsx`
  - `src/hooks/useOrderTracking.ts`

### Implementation Steps
1. Route: `/:slug/order/:orderId` (add to `app.tsx`)
2. Fetch order by `orderId` from `orders` table (public read with service role for own order via order_id UUID)
3. Subscribe to Supabase Realtime on `orders:id=eq.{orderId}`
4. `OrderTimeline`: vertical progress bar with steps: Recibido → Confirmado → En Preparación → Listo → Entregado
5. Show estimated time, payment instructions (if pending), WhatsApp CTA

### Acceptance Criteria
- [ ] Status updates in real-time (< 3s lag)
- [ ] All order statuses displayed correctly with icons
- [ ] WhatsApp CTA on every step
- [ ] Works without authentication (public page)

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors

---

## BETA-02-004: Admin Analytics Dashboard

**Agent:** Beta
**Sprint:** 2
**Priority:** P1
**Estimate:** 14 hours
**Dependencies:** BETA-01-004, ALPHA-01-001

### Context
Restaurant owners need visibility into their business performance. This dashboard shows key metrics using data from the `orders` table.

### Technical Specification
- **Files to create/modify:**
  - `src/pages/AnalyticsPage.tsx`
  - `src/components/admin/analytics/DailyOrdersChart.tsx`
  - `src/components/admin/analytics/RevenueChart.tsx`
  - `src/components/admin/analytics/TopProductsList.tsx`
  - `src/components/admin/analytics/KPICards.tsx`
  - `src/hooks/useAnalytics.ts`

### Implementation Steps
1. KPI Cards: Total pedidos hoy, Ingresos hoy, Ticket promedio, Pedidos pendientes — all real-time
2. `DailyOrdersChart`: bar chart (last 30 days), using native SVG (no chart library)
3. `RevenueChart`: line chart (last 30 days revenue in MXN)
4. `TopProductsList`: SELECT product_name, SUM(quantity) as total FROM order_items GROUP BY product_name ORDER BY total DESC LIMIT 10
5. Date range picker: Hoy / Esta semana / Este mes / Custom
6. Route: `/:slug/admin/analytics` (add to `app.tsx`)

### Acceptance Criteria
- [ ] KPI cards show live data
- [ ] Charts render without external chart library
- [ ] Date range filter works
- [ ] All figures in MXN
- [ ] Mobile responsive

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors

---

## AGENT GAMMA — SDET / Quality

---

## GAMMA-02-001: Storefront Performance Audit

**Agent:** Gamma
**Sprint:** 2
**Priority:** P1
**Estimate:** 8 hours
**Dependencies:** BETA-01-002

### Context
The storefront is the customer-facing revenue surface. Poor Core Web Vitals mean lost orders. Lighthouse CI enforces performance budgets on every PR.

### Technical Specification
- **Files to create/modify:**
  - `.github/workflows/lighthouse.yml`
  - `lighthouserc.js`
  - `docs/testing/performance_lighthouse.md`

### Implementation Steps
1. Install `@lhci/cli` as devDependency
2. Create `lighthouserc.js`:
   ```javascript
   module.exports = {
     ci: {
       collect: { url: ['http://localhost:5173/demo'], numberOfRuns: 3 },
       assert: {
         assertions: {
           'categories:performance': ['error', { minScore: 0.8 }],
           'first-contentful-paint': ['error', { maxNumericValue: 2000 }],
           'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
           'uses-optimized-images': 'warn',
         },
       },
     },
   };
   ```
3. Create GitHub Actions workflow: runs Lighthouse CI on every PR targeting `main`
4. Document baseline metrics in `docs/testing/performance_lighthouse.md`

### Acceptance Criteria
- [ ] Lighthouse CI runs on PR
- [ ] Performance score ≥ 80
- [ ] FCP ≤ 2000ms
- [ ] CLS ≤ 0.1

### Definition of Done
- [ ] All AC items checked
- [ ] `lighthouserc.js` created
- [ ] `.github/workflows/lighthouse.yml` created

---

## GAMMA-02-002: Payment Flow E2E — Checkout Pro

**Agent:** Gamma
**Sprint:** 2
**Priority:** P0
**Estimate:** 10 hours
**Dependencies:** ALPHA-02-002, GAMMA-01-002

### Context
Card payments via Checkout Pro involve a redirect flow. E2E tests must verify the full redirect + IPN webhook simulation.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/e2e/checkout_card.spec.ts`
  - `src/tests/e2e/helpers/mockCheckoutPro.ts`
  - `src/tests/integration/mpWebhookCard.test.ts`

### Implementation Steps
1. Mock MP Preferences API to return a mock `init_point` URL
2. E2E test: verify redirect to MP checkout page URL
3. Integration test: simulate IPN callback for card payment `approved`
4. Verify order status updates to `confirmed` after IPN

### Acceptance Criteria
- [ ] E2E: redirect to MP init_point URL happens
- [ ] Integration: IPN approved → order confirmed
- [ ] Integration: IPN failure → order payment_status='rejected'

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors

---

## GAMMA-02-003: Billing Accuracy Tests

**Agent:** Gamma
**Sprint:** 2
**Priority:** P1
**Estimate:** 8 hours
**Dependencies:** ALPHA-02-004

### Context
Billing errors directly impact revenue and tenant trust. Edge cases like month boundaries and zero usage must be verified.

### Technical Specification
- **Files to create/modify:**
  - `src/tests/integration/billingAggregator.test.ts`
  - `docs/testing/billing_accuracy.md`

### Implementation Steps
1. Test: tenant with 0 events in month → invoice amount = base plan price
2. Test: tenant with exactly 100 orders (at limit) → no overage charge
3. Test: tenant with 101 orders → $1 MXN overage on invoice
4. Test: month boundary events (23:59:59 Dec 31 vs 00:00:00 Jan 1) → counted in correct month
5. Test: idempotency — run aggregator twice for same month → same invoice, no duplicate

### Acceptance Criteria
- [ ] All 5 edge cases pass
- [ ] Month boundary correctly attributed
- [ ] Duplicate run creates no duplicate invoice

### Definition of Done
- [ ] All AC items checked
- [ ] TypeScript compiles with zero errors

---

## GAMMA-02-004: Cross-browser Testing Matrix

**Agent:** Gamma
**Sprint:** 2
**Priority:** P1
**Estimate:** 6 hours
**Dependencies:** GAMMA-01-002

### Context
The storefront must work on Safari and mobile Chrome which have historically different behavior for CSS Grid, Flexbox, and Web Audio API.

### Technical Specification
- **Files to create/modify:**
  - `playwright.config.ts` (extend existing with Safari + mobile)
  - `src/tests/e2e/cross_browser.spec.ts`
  - `docs/testing/cross_browser_matrix.md`

### Implementation Steps
1. Update `playwright.config.ts` projects array:
   ```typescript
   { name: 'safari', use: { ...devices['Desktop Safari'] } },
   { name: 'mobile-chrome', use: { ...devices['Pixel 5'] } },
   { name: 'mobile-safari', use: { ...devices['iPhone 13'] } },
   ```
2. Create `cross_browser.spec.ts`: verify storefront renders, cart works, checkout form submits across all browsers
3. Document known Safari-specific issues (Web Audio API requires user gesture)

### Acceptance Criteria
- [ ] Tests run on Safari, Mobile Chrome, Mobile Safari
- [ ] Storefront renders correctly on 375px viewport (iPhone)
- [ ] Cart localStorage works on all browsers

### Definition of Done
- [ ] All AC items checked
- [ ] `playwright.config.ts` updated with 3 new projects

---

*Sprint 02 Total: 15 tickets | Estimated: ~136 hours*
*P0: 4 tickets (SEC-02-001, ALPHA-02-001, ALPHA-02-002, BETA-02-001, GAMMA-02-002)*
*P1: 11 tickets*
