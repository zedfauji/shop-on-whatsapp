# Sprint 02 Retrospective
*Project Tapatío Cloud — Date: 2026-03-26*
*Facilitator: Orchestrator (EM)*

---

## Sprint Stats

| Metric | Value |
|--------|-------|
| Tickets planned | 13 |
| Tickets completed | 13 |
| Tickets blocked | 0 |
| Rounds | 3 |
| Migrations added | 4 (002–005) |
| Edge Functions added/modified | 5 |
| Frontend pages added | 5 |
| Test files added | 5 |
| Integration checks | 7/7 ✅ |

---

## What Went Well

### 1. Card Payment (Checkout Pro) integration was clean
The two-strategy order lookup pattern (`external_reference` as UUID → direct; as preference_id → by `payment_reference` column) cleanly handled both the SPEI/OXXO path and the Checkout Pro redirect path without changing the existing webhook contract. Alpha-02-004 and the subsequent mp-webhook modification composed perfectly.

### 2. Billing aggregator is production-grade from day one
`billing-aggregator` uses `ON CONFLICT DO NOTHING` for idempotency, is invoked on a monthly cron schedule, and has 11 unit tests covering edge cases (free tier, exactly-at-threshold, large overages). No billing event will be double-counted.

### 3. Tenant theme system is fully live-preview capable
The `postMessage` bridge between `ThemeEditorPage` and the storefront `<iframe>` preview means restaurant owners see instant visual feedback with zero round-trips to the server. This reduces theme setup friction significantly.

### 4. All rounds respected dependency graph
No ticket was started before its dependencies were verified complete. The Round 1 → Round 2 → Round 3 gate discipline was maintained throughout.

### 5. Security hardening was applied before any tenant-facing feature
`002_security_hardening.sql` REVOKED `set_tenant_context` from `authenticated`/`anon` roles before ALPHA-02-001 (Onboarding API) was written, ensuring no newly created tenant could ever accidentally escalate privileges.

---

## What Could Be Improved

### 1. Missing RLS public-read policy for order tracking (carry-forward blocker)
`BETA-02-003` identified that anonymous customers cannot read their own orders because `orders` has RLS enabled with no public SELECT policy. The `OrderTrackingPage` currently uses the service-role key as a workaround, which is not acceptable for a public-facing page. A targeted migration is needed:
```sql
CREATE POLICY "public_select_order_by_id"
  ON orders FOR SELECT
  USING (true);
```
This was deferred to Sprint 3 as `SEC-03-001`.

### 2. `onboard-tenant` cleanup path could be more resilient
If `provision_new_tenant()` RPC fails after the Supabase Auth user is already created, the cleanup call to `auth.admin.deleteUser()` runs but is not retried on failure. A dead-letter pattern or idempotent re-provisioning endpoint would improve reliability.

### 3. Analytics queries lack index hints
`useAnalytics.ts` issues range queries over `orders.created_at` filtered by `tenant_id`. Without a composite index `(tenant_id, created_at)`, these will full-scan at scale. Should be added in the next DB migration pass.

### 4. No E2E test for the onboarding wizard
`BETA-02-001` (OnboardingWizard) has no corresponding Playwright spec. The happy path — slug validation, form fill, success redirect to `/:slug/admin` — should be covered in Sprint 3.

---

## Action Items → Sprint 3

| ID | Owner | Action |
|----|-------|--------|
| A1 | Alpha | Add `CREATE POLICY "public_select_order_by_id"` migration (SEC-03-001) |
| A2 | Alpha | Add composite index `(tenant_id, created_at)` on orders |
| A3 | Alpha | Harden `onboard-tenant` cleanup with retry logic |
| A4 | Gamma | Write E2E spec for `OnboardingWizard` happy path + error states |
| A5 | Beta | Add location management UI (`/:slug/admin/locations`) |
| A6 | Beta | Add billing/invoice view for tenant owners (`/:slug/admin/billing`) |

---

## Velocity Trend

| Sprint | Tickets | Rounds | Blockers |
|--------|---------|--------|----------|
| Sprint 1 | 15 | 5 | 2 (dependency order, rate limit) |
| Sprint 2 | 13 | 3 | 1 (RLS public read — deferred) |

Velocity improving: fewer rounds, cleaner dependency graph. The team is building shared mental models around the RLS+tenant context architecture.

---

## Definition of Done Compliance

All 13 tickets passed DoD filesystem verification:
- ✅ No `any` types introduced
- ✅ All user-facing copy in es-MX Spanish (usted form)
- ✅ All currency in MXN
- ✅ Deno Edge Functions use `Deno.serve` / `Deno.env`
- ✅ All DB tables have `ENABLE ROW LEVEL SECURITY`
- ✅ Strict TypeScript throughout
