# Tenant Provisioning Test Plan
*Project Tapatío Cloud — Sprint 1*

## Overview

Every new customer triggers `provision_new_tenant(p_name, p_slug, p_owner_email)`.
This function must atomically create 4 rows across 4 tables (tenant, user, location, category)
and immediately enforce RLS isolation for the new tenant.

This document covers the 6 test suites (18 test cases) in
`src/tests/integration/provisioning.test.ts`.

---

## Execution Instructions

### Prerequisites

| Requirement | Details |
|---|---|
| Deno runtime | >= 1.40 |
| Supabase project | `001_initial_schema.sql` applied |
| Environment variables | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |

### Run command

```bash
deno test --allow-env --allow-net src/tests/integration/provisioning.test.ts
```

### With `.env` file

```bash
export $(cat .env | xargs) && deno test --allow-env --allow-net src/tests/integration/provisioning.test.ts
```

### Run a single suite

```bash
deno test --allow-env --allow-net --filter "Suite 1" src/tests/integration/provisioning.test.ts
```

---

## Test Suites

### Suite 1 — Happy Path (4 test cases)

Verifies that a single successful call to `provision_new_tenant` produces exactly
the required rows with correct field values.

| Test ID | Description | Assertion |
|---|---|---|
| S1-T1 | Return value is a valid UUID | `typeof === 'string'`, length 36, matches UUID regex |
| S1-T2 | Exactly 1 tenant row created | `plan_tier='starter'`, slug matches input |
| S1-T3 | Exactly 1 owner user row created | `role='owner'`, `email='owner@test.mx'` |
| S1-T4 | Exactly 1 default location row created | `timezone='America/Mexico_City'` |
| S1-T5 | Exactly 1 root category row created | `name='Menú Principal'`, `parent_id IS NULL` |

### Suite 2 — Duplicate Slug Constraint (2 test cases)

Verifies that the `UNIQUE` constraint on `tenants.slug` is enforced and that
no partial data is left after the failure.

| Test ID | Description | Assertion |
|---|---|---|
| S2-T1 | Second call with same slug throws | `assertRejects()` catches error |
| S2-T2 | Only 1 tenant row exists with that slug | `COUNT(*) = 1` after both calls |

### Suite 3 — Invalid Input Validation (4 test cases)

Verifies that the `RAISE EXCEPTION` guards inside `provision_new_tenant` reject
bad inputs before any `INSERT` executes.

| Test ID | Description | Input | Assertion |
|---|---|---|---|
| S3a-T1 | Invalid email format throws | `'not-an-email'` | `assertRejects()` |
| S3a-T2 | Invalid email: zero tenant rows created | `'not-an-email'` | `COUNT(*) = 0` for that slug |
| S3b-T1 | Slug with spaces throws | `'slug with spaces'` | `assertRejects()` |
| S3c-T1 | Slug with uppercase throws | `'SlugUpperCase'` | `assertRejects()` |

### Suite 4 — RLS Isolation Between Two Tenants (2 test cases)

Verifies that `set_tenant_context` correctly scopes queries so one tenant cannot
see another tenant's data.

| Test ID | Description | Assertion |
|---|---|---|
| S4-T1 | Tenant B sees 0 rows in `orders` (Tenant A has 3) | `COUNT = 0` with Tenant B context |
| S4-T2 | Tenant A sees its own 3 rows in `orders` | `COUNT = 3` with Tenant A context |

### Suite 5 — New Tenant Sees Zero Foreign Data (1 test case, 11 table checks)

Provisions a fresh Tenant C alongside a pre-seeded existing tenant. Verifies
that Tenant C sees zero rows in every data table.

| Table | Expected count (Tenant C context) |
|---|---|
| `tenants` | 1 (own row only) |
| `users` | 1 (own provisioned owner) |
| `locations` | 1 (own provisioned location) |
| `categories` | 1 (own provisioned category) |
| `products` | 0 |
| `modifier_groups` | 0 |
| `modifier_options` | 0 |
| `orders` | 0 |
| `order_items` | 0 |
| `order_item_modifiers` | 0 |
| `billing_usage_events` | 0 |

### Suite 6 — Atomicity / Transaction Rollback (3 test cases)

Verifies that any failure inside `provision_new_tenant` rolls back all inserts,
leaving the database in a clean state.

| Test ID | Description | Assertion |
|---|---|---|
| S6-T1 | Invalid email → no tenant row | `COUNT(*) = 0` for that slug |
| S6-T2 | Invalid email → no orphan user row | user count unchanged |
| S6-T3 | Duplicate slug failure → exactly 1 tenant | `COUNT(*) = 1` (no partial row) |

### Meta Check — RLS Enabled on All Tables (1 test case)

Queries `pg_tables` directly to confirm `rowsecurity = true` for all 11
application tables.

---

## Expected Results Matrix

| Suite | Pass Criteria |
|---|---|
| 1 — Happy Path | All 5 assertions pass; tenant+user+location+category exist with correct values |
| 2 — Duplicate Slug | Exception thrown; exactly 1 row in DB |
| 3 — Invalid Input | All 4 exceptions thrown; zero rows for slugs that were rejected |
| 4 — RLS Isolation | Cross-tenant query = 0; own-tenant query = 3 |
| 5 — Zero Foreign Data | All 11 table counts match expected values (0 for data tables) |
| 6 — Atomicity | Zero partial rows after any failed provisioning call |
| Meta | All 11 tables: `rowsecurity = true` |

---

## Cleanup Strategy

Tests follow a **try/finally** pattern:

1. `cleanupTenantById(svc, tenantId)` — deletes by UUID after each test. Cascades to all child tables.
2. `cleanupTestTenantsBySlugPattern(svc)` — runs at the start and end of the suite, deleting any rows with `slug LIKE 'test-prov-%'`. Acts as a safety net for interrupted runs.

All test slugs follow the pattern `test-prov-<label>-<timestamp>` to ensure uniqueness across parallel runs.

---

## Troubleshooting Guide

### "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables must be set"

Both variables must be exported before running. Verify with:

```bash
echo $SUPABASE_URL
echo $SUPABASE_SERVICE_ROLE_KEY
```

### "provision_new_tenant failed: relation 'tenants' does not exist"

The migration has not been applied. Run:

```bash
supabase db push
# or
supabase migration up
```

### RLS isolation tests fail with unexpected non-zero counts

The `set_tenant_context` RPC sets a **session-local** variable (`app.current_tenant`).
If the Supabase JS client is reused across tests without resetting context, one test's
context may bleed into the next.

Resolution: each test that relies on tenant context calls `setTenantContext()` explicitly
before querying. The service-role client is recreated per test file load (not per test),
so context must be set explicitly in each test that needs it.

### "count is null" assertion failures

This occurs when the Supabase `head: true` count query returns `null` rather than `0`.
The helper `countRows()` normalises `null` to `0` via `count ?? 0`.

If this still fails, check that the table exists and RLS is not blocking the service-role
client (the service role bypasses all RLS by design).

### Duplicate slug test is flaky (second call does not always throw)

The test uses a fixed slug `test-prov-dup-slug-test` rather than a timestamp-based slug.
If a previous run left a row with this slug, the first call will throw instead of the second.
The cleanup block at the end of the test deletes by slug as a safeguard. Run the post-suite
sweep manually if needed:

```sql
DELETE FROM tenants WHERE slug LIKE 'test-prov-%';
```

### Suite 6 atomicity test passes but data is actually left behind

Verify that the `provision_new_tenant` function in the migration includes the
`EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION ...` block. Without it, Postgres does
not guarantee a rollback on partial failures when called via RPC.

---

## Pass Criteria Summary

- [ ] `provision_new_tenant` creates exactly 1 tenant + 1 user + 1 location + 1 category
- [ ] Duplicate slug throws exception with no partial data
- [ ] Invalid inputs (bad email, bad slug) throw before any INSERT
- [ ] New tenant sees zero rows from any other tenant's data tables
- [ ] RLS verified active on all 11 tables for new tenant
- [ ] Test cleanup: no test data remains after suite completes
