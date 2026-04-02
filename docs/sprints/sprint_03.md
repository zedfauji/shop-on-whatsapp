# Sprint 03 Backlog — Project Tapatío Cloud
*Generated: 2026-03-26 | Based on Sprint 2 Retro + Product Roadmap*

---

## Sprint Goal

**"Production-ready multi-location operations and tenant self-service."**

By end of Sprint 3, a restaurant group owner can:
1. Manage multiple locations from a single tenant account
2. View their monthly invoice and usage within the admin panel
3. Complete onboarding including email verification (no support ticket needed)
4. Trust that all public-facing pages (storefront, order tracking) are secure and performant under load

---

## Dependency Graph

```
SEC-03-001 ──► BETA-03-003 (order tracking public access)
ALPHA-03-001 ──► BETA-03-001 (locations API → locations UI)
ALPHA-03-002 ──► BETA-03-002 (invoices API → billing UI)
ALPHA-03-003 ──► GAMMA-03-003 (email verification API → E2E test)
BETA-02-001 (S2✅) ──► GAMMA-03-004 (onboarding E2E)
ALPHA-03-004 ──► GAMMA-03-001 (DB indexes → load test)
GAMMA-03-002 (independent)
```

---

## Round Plan

| Round | Tickets | Gate |
|-------|---------|------|
| 1 | SEC-03-001, ALPHA-03-001, ALPHA-03-002, ALPHA-03-003, ALPHA-03-004, GAMMA-03-002 | All Sprint 2 deps met |
| 2 | BETA-03-001, BETA-03-002, BETA-03-003, GAMMA-03-001 | Round 1 done |
| 3 | GAMMA-03-003, GAMMA-03-004 | Round 2 done |

**Critical path:** SEC-03-001 → BETA-03-003 (2 rounds)

---

## Tickets

---

### SEC-03-001 · Public Order SELECT Policy
**Round:** 1 | **Agent:** Alpha | **Deps:** none

**Goal:** Allow anonymous customers to read their own order by UUID from the tracking page, without exposing all orders.

**Acceptance Criteria:**
- `CREATE POLICY "public_select_order_by_id" ON orders FOR SELECT USING (true)` applied in new migration
- Policy name and migration file exist
- Verified: unauthenticated Supabase client can `SELECT * FROM orders WHERE id = $1` for a known order UUID
- Existing authenticated RLS policies remain unchanged (INSERT/UPDATE still require tenant context)

**Files:**
- `supabase/migrations/006_public_order_select.sql`

**DoD:**
- [ ] Migration file exists with correct policy
- [ ] No existing policies modified or dropped
- [ ] Comment in migration explains the security rationale (tracking page = public read by UUID)

---

### ALPHA-03-001 · Locations CRUD API
**Round:** 1 | **Agent:** Alpha | **Deps:** none

**Goal:** Edge Function to manage restaurant locations (branches) within a tenant.

**Acceptance Criteria:**
- `GET /locations` — lists all locations for current tenant (ordered by name)
- `POST /locations` — creates a new location (name, address, phone, wasender_session_id optional)
- `PATCH /locations/:id` — updates name/address/phone/wasender_session_id
- `DELETE /locations/:id` — soft-delete (sets `deleted_at`, does not hard delete)
- All operations require valid JWT with `tenant_id` claim; uses `withTenantContext` middleware
- Zod validation on request bodies
- `wasender_session_id` is nullable — if null, location uses tenant default WhatsApp session

**Files:**
- `src/supabase/functions/locations/index.ts`
- `src/types/location.ts` — `Location`, `CreateLocationRequest`, `UpdateLocationRequest`

**DoD:**
- [ ] Function handles GET/POST/PATCH/DELETE via method dispatch
- [ ] All 4 methods return correct status codes (200/201/204/404)
- [ ] `withTenantContext` wraps all operations
- [ ] No `any` types

---

### ALPHA-03-002 · Invoices Read API
**Round:** 1 | **Agent:** Alpha | **Deps:** none

**Goal:** Expose monthly invoices to authenticated tenant owners.

**Acceptance Criteria:**
- `GET /invoices` — returns all invoices for the current tenant, newest first
- `GET /invoices/:billing_month` — returns single invoice for `YYYY-MM` billing month
- Read-only (billing-aggregator writes, API only reads)
- Returns 404 if no invoice exists for the requested month
- Requires authenticated JWT with `role = 'owner'`

**Files:**
- `src/supabase/functions/invoices/index.ts`
- `src/types/invoice.ts` — `Invoice`, `InvoiceStatus` (pending, paid, overdue)

**DoD:**
- [ ] GET list and GET single both implemented
- [ ] 403 returned if role ≠ 'owner'
- [ ] No `any` types

---

### ALPHA-03-003 · Email Verification Flow
**Round:** 1 | **Agent:** Alpha | **Deps:** none

**Goal:** After `onboard-tenant` creates the Supabase Auth user, trigger email verification and handle the confirmation callback.

**Acceptance Criteria:**
- `onboard-tenant` response includes `{ requires_verification: true }` when Supabase sends a confirmation email
- New Edge Function `verify-email` handles the `GET /verify-email?token_hash=...&type=signup` callback from Supabase Auth email link
- On valid token: redirects to `/:slug/admin?verified=true`
- On invalid/expired token: redirects to `/signup?error=verification_failed`
- Uses `supabase.auth.verifyOtp({ token_hash, type: 'signup' })`

**Files:**
- `src/supabase/functions/verify-email/index.ts`
- `supabase/migrations/007_email_verification.sql` — no schema changes needed; migration adds a comment documenting the flow

**DoD:**
- [ ] Function handles GET with `token_hash` + `type` params
- [ ] Correct redirects on success and failure
- [ ] No `any` types

---

### ALPHA-03-004 · Performance Indexes
**Round:** 1 | **Agent:** Alpha | **Deps:** none

**Goal:** Add missing composite indexes to support analytics and order queue queries at scale.

**Acceptance Criteria:**
- `CREATE INDEX CONCURRENTLY idx_orders_tenant_created ON orders (tenant_id, created_at DESC)`
- `CREATE INDEX CONCURRENTLY idx_orders_tenant_status ON orders (tenant_id, status)`
- `CREATE INDEX CONCURRENTLY idx_billing_usage_tenant_ts ON billing_usage_events (tenant_id, created_at DESC)`
- `CREATE INDEX CONCURRENTLY idx_products_tenant_category ON products (tenant_id, category_id)` (supports menu builder queries)
- All use `CONCURRENTLY` to avoid table locks

**Files:**
- `supabase/migrations/008_performance_indexes.sql`

**DoD:**
- [ ] All 4 indexes in migration
- [ ] All use `CREATE INDEX CONCURRENTLY`
- [ ] Migration is idempotent (uses `IF NOT EXISTS`)

---

### GAMMA-03-002 · RLS Cross-Tenant Isolation Re-audit
**Round:** 1 | **Agent:** Gamma | **Deps:** none

**Goal:** Extend the RLS security audit to cover the 3 new tables added in Sprint 2 (invoices, locations with wasender_session_id column, tenant theme/logo_url column).

**Acceptance Criteria:**
- Tests verify that tenant A cannot read tenant B's invoices
- Tests verify that the `theme` JSONB column on `tenants` is only readable/writable by the correct tenant
- Tests verify `product-images` storage bucket RLS: tenant A cannot read/write tenant B's images
- All existing 33 tests still pass (no regressions)
- Add ≥ 9 new test cases

**Files:**
- `src/tests/security/rls_audit.test.ts` (extend)
- `src/tests/security/helpers/tenantFactory.ts` (extend if needed)

**DoD:**
- [ ] ≥ 42 total test cases (33 existing + 9 new)
- [ ] Invoices, theme, and storage RLS all covered
- [ ] No `any` types

---

### BETA-03-001 · Locations Management UI
**Round:** 2 | **Agent:** Beta | **Deps:** ALPHA-03-001

**Goal:** Admin UI for managing restaurant locations.

**Acceptance Criteria:**
- Route `/:slug/admin/locations` shows all locations in a list
- "Agregar sucursal" button opens a modal/drawer with `CreateLocationRequest` form
- Each location row has Edit and Delete (soft) actions
- Edit form pre-fills existing values
- After save/delete, list refreshes via React Query invalidation
- Empty state: "Aún no tiene sucursales. Agregue una para comenzar."
- All copy in es-MX Spanish

**Files:**
- `src/hooks/useLocations.ts` — React Query CRUD, calls `/functions/v1/locations`
- `src/components/admin/locations/LocationList.tsx`
- `src/components/admin/locations/LocationForm.tsx` — name, address, phone, wasender_session_id (optional)
- `src/pages/LocationsPage.tsx`
- `src/app.tsx` — add `/:slug/admin/locations` route
- `src/types/location.ts` — import from Alpha (may already exist)

**DoD:**
- [ ] List, create, edit, delete all functional
- [ ] Optimistic UI updates via React Query
- [ ] No `any` types

---

### BETA-03-002 · Billing & Invoice UI
**Round:** 2 | **Agent:** Beta | **Deps:** ALPHA-03-002

**Goal:** Tenant owner can view current month usage and past invoices from the admin panel.

**Acceptance Criteria:**
- Route `/:slug/admin/billing` shows:
  - Current month: orders used, WhatsApp messages used, estimated amount
  - Past invoices table: month, orders, WA messages, amount, status badge (Pendiente/Pagado/Vencido)
- Status badges use design system colors (Pendiente=gold, Pagado=green, Vencido=red)
- "No hay facturas anteriores" empty state
- Amounts formatted as `$X,XXX.XX MXN`

**Files:**
- `src/hooks/useInvoices.ts` — React Query, calls `/functions/v1/invoices`
- `src/components/admin/billing/InvoiceTable.tsx`
- `src/components/admin/billing/CurrentUsageCard.tsx`
- `src/pages/BillingPage.tsx`
- `src/app.tsx` — add `/:slug/admin/billing` route

**DoD:**
- [ ] Current usage and past invoices rendered
- [ ] Currency formatted correctly (MXN)
- [ ] No `any` types

---

### BETA-03-003 · Order Tracking Public Access Fix
**Round:** 2 | **Agent:** Beta | **Deps:** SEC-03-001

**Goal:** Fix `OrderTrackingPage` to use the anon Supabase client (not service role) now that the public SELECT policy is in place.

**Acceptance Criteria:**
- `useOrderTracking.ts` uses `createBrowserClient` (anon key) instead of service role
- Realtime subscription for order status updates still works
- No service role key ever sent to the browser
- Test: unauthenticated fetch of order by UUID returns 200 with order data

**Files:**
- `src/hooks/useOrderTracking.ts` (modify — replace service role with anon client)
- `src/lib/supabaseClient.ts` (use existing anon client)

**DoD:**
- [ ] No service role key in browser-side code
- [ ] Realtime subscription still active
- [ ] No `any` types

---

### GAMMA-03-001 · Load Test — Full Order Flow
**Round:** 2 | **Agent:** Gamma | **Deps:** ALPHA-03-004

**Goal:** Validate that performance indexes hold up under concurrent order creation + status queries.

**Acceptance Criteria:**
- k6 script simulates 50 VUs for 60s:
  - 70% of VUs: POST to `create-order` (SPEI payment method)
  - 30% of VUs: GET order status from `OrderTrackingPage` Supabase query
- Thresholds: p95 < 3000ms, error rate < 1%
- Script uses `bulk_orders.json` fixtures for request bodies

**Files:**
- `src/tests/performance/full_order_flow.load.ts`
- Update `docs/testing/performance_load.md` with results template

**DoD:**
- [ ] k6 script exists with 50 VU / 60s config
- [ ] Both order creation and status check scenarios present
- [ ] Thresholds defined in script options

---

### GAMMA-03-003 · Email Verification E2E
**Round:** 3 | **Agent:** Gamma | **Deps:** ALPHA-03-003

**Goal:** E2E test for the email verification callback flow.

**Acceptance Criteria:**
- Test 1: Valid `token_hash` → redirect to `/:slug/admin?verified=true` (mock `auth.verifyOtp` returns user)
- Test 2: Expired `token_hash` → redirect to `/signup?error=verification_failed`
- Test 3: Missing `token_hash` → 400 response
- Uses `page.route` to mock the `verify-email` Edge Function response

**Files:**
- `src/tests/e2e/email_verification.spec.ts`

**DoD:**
- [ ] 3 test cases
- [ ] No `any` types

---

### GAMMA-03-004 · Onboarding Wizard E2E
**Round:** 3 | **Agent:** Gamma | **Deps:** BETA-02-001 (S2 ✅)

**Goal:** Full Playwright E2E coverage for the tenant onboarding wizard.

**Acceptance Criteria:**
- Test 1: Happy path — select Starter plan → fill details → mock `onboard-tenant` success → see "Ir a mi panel" link → link href is `/{slug}/admin`
- Test 2: `slug_taken` error → shows "Ese nombre de tienda ya está en uso"
- Test 3: `email_taken` error → shows "Ese correo ya está registrado"
- Test 4: Network error → shows "Error de conexión" with retry button
- Test 5: SlugPicker sanitization — typing "Mi Restaurante!" shows sanitized preview `tapatiocloud.mx/mi-restaurante`

**Files:**
- `src/tests/e2e/onboarding.spec.ts`

**DoD:**
- [ ] 5 test cases
- [ ] Mocks `onboard-tenant` Edge Function
- [ ] No `any` types

---

## Definition of Done (Sprint Level)

- [ ] All 12 tickets pass individual DoD checklists
- [ ] Integration verification: 8 cross-cutting checks pass
- [ ] No `any` types in any new file
- [ ] All user-facing copy in es-MX Spanish
- [ ] All new DB objects have RLS enabled
- [ ] `sprint_03_retro.md` written
- [ ] `sprint_04.md` generated

---

## Risks

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| `CONCURRENTLY` index creation fails on Supabase free tier | Low | Medium | Fall back to non-concurrent in migration with comment |
| Supabase Auth `verifyOtp` API changes between Supabase JS versions | Low | High | Pin `@supabase/supabase-js` version, add test vector |
| Onboarding E2E flaky on slow CI (slug sanitization timing) | Medium | Low | Add `page.waitForSelector` before assertion |
