# Test Plan — billing-aggregator Edge Function
**Ticket:** ALPHA-02-004
**Priority:** P1
**Component:** `src/supabase/functions/billing-aggregator/index.ts`
**Migration:** `supabase/migrations/004_billing_tables.sql`

---

## 1. Scope

This plan covers verification of the monthly usage billing aggregation job that:

1. Reads the previous month's usage from `tenant_monthly_usage`
2. Computes invoice amounts per tenant using plan-based pricing
3. Writes draft invoice rows to the `invoices` table
4. Runs idempotently (duplicate executions are safe)

---

## 2. Test Environments

| Layer | Tool | Location |
|---|---|---|
| Unit | Deno test | `src/tests/unit/billingCalculator.test.ts` |
| Integration | Supabase local (Docker) | `src/tests/integration/` |
| E2E / Cron smoke | Supabase hosted staging | Manual / CI scheduled |

---

## 3. Unit Tests — `computeInvoiceAmount`

Run with: `deno test src/tests/unit/billingCalculator.test.ts`

### 3.1 Plan base prices

| Test Case | Inputs | Expected base | Expected overage | Expected total |
|---|---|---|---|---|
| Starter, 0 usage | whatsapp=0, orders=0, plan=starter | 299 | 0 | 299 |
| Growth, 0 usage | whatsapp=0, orders=0, plan=growth | 599 | 0 | 599 |
| Enterprise, 0 usage | whatsapp=0, orders=0, plan=enterprise | 999 | 0 | 999 |
| Unknown plan tier | whatsapp=0, orders=0, plan=legacy_plan | 299 | 0 | 299 |

### 3.2 Order overage boundary conditions

| Test Case | orderCount | Expected order overage |
|---|---|---|
| Exactly at threshold | 100 | 0 |
| One above threshold | 101 | 1.00 |
| Well above threshold | 150 | 50.00 |

### 3.3 WhatsApp overage boundary conditions

| Test Case | whatsappCount | Expected WhatsApp overage |
|---|---|---|
| Exactly at threshold | 500 | 0 |
| One above threshold | 501 | 0.50 |
| 100 above threshold | 600 | 50.00 |

### 3.4 Combined overage

| Test Case | whatsapp | orders | Plan | Expected overage | Expected total |
|---|---|---|---|---|---|
| Both exceeded | 550 | 150 | starter | 75.00 | 374.00 |
| Growth with both | 600 | 110 | growth | 60.00 | 659.00 |

### 3.5 Invariants (property tests)

- `overage` is never negative regardless of inputs
- `total >= base` always
- `total === base + overage` always

---

## 4. Integration Tests

Prerequisites: Supabase local stack running (`supabase start`)

### 4.1 Migration — invoices table

| Step | Expected outcome |
|---|---|
| Apply `004_billing_tables.sql` | Table `invoices` created with all columns and constraints |
| Verify UNIQUE constraint | `INSERT` two rows with same `(tenant_id, billing_month)` → second INSERT fails with unique violation |
| Verify CHECK constraint on status | `INSERT` with `status='invalid'` → fails with check violation |
| Verify RLS policy | Authenticated user with different tenant context → cannot SELECT invoices |

### 4.2 Edge Function — HTTP contract

| Test Case | Request | Expected response |
|---|---|---|
| Missing Authorization header | `POST /billing-aggregator` (no header) | 401 `{ "error": "Unauthorized" }` |
| Wrong bearer token | `Authorization: Bearer wrong_key` | 401 `{ "error": "Unauthorized" }` |
| Valid service role key, no prior data | `Authorization: Bearer <SERVICE_ROLE_KEY>` | 200 `{ processed: 0, skipped: 0, billingMonth: "YYYY-MM" }` |
| Valid key with seeded usage data | Seed `billing_usage_events`, then invoke | 200 with `processed >= 1` |
| Runtime DB error (DB offline) | Invoke with DB unavailable | 500 `{ "error": "<message>" }` |

### 4.3 Idempotency

| Step | Expected outcome |
|---|---|
| Invoke function once | Invoice rows created (`processed = N`) |
| Invoke function second time without changing data | `processed = 0, skipped = 0` (ON CONFLICT DO NOTHING — no error, no duplicate rows) |
| Verify row count | `SELECT COUNT(*) FROM invoices` same before and after second run |

---

## 5. Billing Calculation Scenarios

### 5.1 Starter plan — no overage

- **Setup:** Tenant with `plan_tier = 'starter'`, 300 WhatsApp messages, 80 orders in month
- **Expected invoice:** `base_amount_mxn = 299, overage_amount_mxn = 0, amount_mxn = 299`

### 5.2 Starter plan — order overage only

- **Setup:** Tenant with `plan_tier = 'starter'`, 200 WhatsApp messages, 120 orders
- **Expected:** `base = 299, overage = 20, total = 319`

### 5.3 Starter plan — WhatsApp overage only

- **Setup:** Tenant with `plan_tier = 'starter'`, 700 WhatsApp messages, 50 orders
- **Expected:** `base = 299, overage = 100, total = 399`

### 5.4 Growth plan — both overages

- **Setup:** Tenant with `plan_tier = 'growth'`, 600 WhatsApp messages, 110 orders
- **Expected:** `base = 599, overage = 60, total = 659`

### 5.5 Enterprise plan — high volume, no overage

- **Setup:** Tenant with `plan_tier = 'enterprise'`, 499 WhatsApp, 99 orders
- **Expected:** `base = 999, overage = 0, total = 999`

---

## 6. Cron Schedule Verification

| Check | Method | Expected |
|---|---|---|
| Config entry present | `grep billing-aggregator supabase/config.toml` | `schedule = "0 0 1 * *"` |
| Cron fires at correct time | Supabase Dashboard → Edge Function logs | Invocation logged at ~00:00 on 1st of month |
| Cron does not fire mid-month | Monitor logs for 2+ weeks | No unexpected invocations |

---

## 7. Acceptance Criteria Checklist

- [ ] `invoices` table created with `UNIQUE(tenant_id, billing_month)` constraint
- [ ] Billing aggregator computes correct amounts for starter / growth / enterprise plans
- [ ] Duplicate runs produce no duplicate rows (ON CONFLICT DO NOTHING)
- [ ] Unit tests cover: 0 usage, exact thresholds, +1 over threshold, both overages combined, growth plan base price
- [ ] Cron schedule `"0 0 1 * *"` configured in `supabase/config.toml`
- [ ] TypeScript compiles with zero errors (`deno check src/supabase/functions/billing-aggregator/index.ts`)
- [ ] All unit tests pass (`deno test src/tests/unit/billingCalculator.test.ts`)

---

## 8. How to Run Tests

```bash
# Unit tests (no infrastructure required)
deno test src/tests/unit/billingCalculator.test.ts

# Type-check the Edge Function
deno check src/supabase/functions/billing-aggregator/index.ts

# Start local Supabase stack for integration tests
supabase start

# Apply migration locally
supabase db push

# Invoke the function locally with service role key
curl -X POST http://localhost:54321/functions/v1/billing-aggregator \
  -H "Authorization: Bearer $(supabase status | grep service_role | awk '{print $NF}')" \
  -H "Content-Type: application/json"
```
