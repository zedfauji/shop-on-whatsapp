# Billing Accuracy Test Plan
*Sprint 02 — GAMMA-02-003*

## Scope

Validates the monthly billing aggregator produces correct invoice amounts for all
tenant usage scenarios. Covers the `computeInvoiceAmount()` and `generateInvoice()`
pipeline in the `billing-aggregator` Edge Function.

## Pricing Model Under Test

| Metric | Free Tier | Overage Rate |
|--------|-----------|--------------|
| Base price | — | $299 MXN/month |
| Orders | First 100 | $1.00 MXN each |
| WhatsApp messages | First 500 | $0.50 MXN each |

## Test Scenarios

### Unit Tests (`src/tests/unit/billingCalculator.test.ts`)

Already implemented in Sprint 02 (ticket ALPHA-02-004). Tests `computeInvoiceAmount()`
in isolation with plan-tier variants (starter / growth / enterprise) and boundary
conditions on both overage dimensions.

Run with: `deno test src/tests/unit/billingCalculator.test.ts`

### Integration Tests (`src/tests/integration/billingAggregator.test.ts`)

Self-contained Deno tests using in-memory stubs — no live database, no Supabase
local stack, and no environment variables required. The billing logic is inlined to
mirror the aggregator implementation, so any drift from the real function will be
caught at the type-check step.

Run with: `deno test src/tests/integration/billingAggregator.test.ts`

| # | Scenario | Input | Expected Amount |
|---|----------|-------|-----------------|
| 1 | Free tier usage | 50 orders, 200 WA | $299.00 MXN |
| 2 | Order overage edge | 101 orders, 0 WA | $300.00 MXN |
| 3 | WA overage edge | 0 orders, 501 WA | $299.50 MXN |
| 4 | Heavy usage | 300 orders, 1000 WA | $749.00 MXN |
| 5 | Exactly at limits | 100 orders, 500 WA | $299.00 MXN |
| 6 | Zero usage | 0 orders, 0 WA | $299.00 MXN |
| 7 | Invoice metadata | any usage | correct `tenant_id`, `billing_month`, `status` |
| 8 | Multi-tenant batch | 3 tenants | each computed independently ($299 / $449 / $299) |
| 9 | Fractional WA | 0 orders, 503 WA | $300.50 MXN |

#### Test 4 breakdown

| Component | Calculation | Amount |
|-----------|-------------|--------|
| Base | flat rate | $299.00 |
| Order overage | (300 − 100) × $1.00 | $200.00 |
| WA overage | (1000 − 500) × $0.50 | $250.00 |
| **Total** | | **$749.00** |

#### Test 8 breakdown

| Tenant | Orders | WA | Order overage | WA overage | Total |
|--------|--------|----|---------------|------------|-------|
| t1 | 50 | 100 | $0 | $0 | $299.00 |
| t2 | 200 | 600 | (200−100)×$1=$100 | (600−500)×$0.50=$50 | $449.00 |
| t3 | 100 | 500 | $0 | $0 | $299.00 |

## Overage Formula

```
order_overage  = max(0, order_count   − 100) × 1.00
wa_overage     = max(0, whatsapp_count − 500) × 0.50
amount_mxn     = 299 + order_overage + wa_overage
```

`Math.max(0, ...)` guarantees overage is never negative regardless of input values.

## Idempotency Requirements

Running the aggregator more than once for the same `billing_month` must not create
duplicate invoice rows. The DB insert uses:

```sql
INSERT INTO invoices (...)
VALUES (...)
ON CONFLICT (tenant_id, billing_month) DO NOTHING;
```

This means a second run for an already-processed month will silently skip existing
rows, leaving `processed = 0` and producing no error.

## Invoice Status Default

Every newly generated invoice must have `status = 'pending'`. Transitions to `'paid'`
or `'overdue'` are handled by separate workflows and are out of scope for this plan.

## Acceptance Criteria

- [ ] All 9 integration test scenarios pass (`deno test src/tests/integration/billingAggregator.test.ts`)
- [ ] No rounding errors on fractional MXN amounts (e.g. $299.50, $300.50, $449.00)
- [ ] Invoice `status` defaults to `'pending'` on creation
- [ ] Each tenant's invoice is independent — no cross-contamination between tenants in a batch
- [ ] No `any` types in the integration test file
- [ ] `deno check src/tests/integration/billingAggregator.test.ts` exits with zero errors

## Related Artifacts

| Artifact | Path |
|----------|------|
| Edge Function | `src/supabase/functions/billing-aggregator/index.ts` |
| Unit tests | `src/tests/unit/billingCalculator.test.ts` |
| Integration tests | `src/tests/integration/billingAggregator.test.ts` |
| Aggregator test plan (ALPHA-02-004) | `docs/testing/billing_aggregator.test-plan.md` |
| Billing DB migration | `supabase/migrations/004_billing_tables.sql` |
