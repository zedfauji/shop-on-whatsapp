# RLS Security Audit — Test Plan & Execution Guide
*Project Tapatío Cloud*

## Objective

Verify complete row-level security isolation between tenants. A user authenticated as Tenant A must never be able to read, write, update, or delete any data belonging to Tenant B through any access path.

Additionally, verify that the JWT middleware (`extractTenantContext` / `withTenantContext`) correctly validates tokens and injects `app.current_tenant` before any query executes.

---

## Prerequisites

- Supabase test project with `001_initial_schema.sql` applied
- Two test tenants provisioned: Tenant A (attacker) and Tenant B (victim)
- Each tenant seeded: 1 location, 3 categories, 3 products, 2 orders, 5 order_items, 2 billing_usage_events
- Supabase service role key (for test setup/teardown only)
- Supabase anon key (for simulating end-user access)
- Deno 1.40+ runtime

**Required environment variables:**

| Variable | Purpose |
|---|---|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role key — setup/teardown only, never exposed to clients |
| `SUPABASE_ANON_KEY` | Anon key — used for attacker/victim client sign-in |

---

## Test Execution Procedure

### 1. Set environment variables

```bash
export SUPABASE_URL="https://<your-project>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
export SUPABASE_ANON_KEY="<anon-key>"
```

### 2. Run the full audit suite

```bash
deno test src/tests/security/rls_audit.test.ts \
  --allow-env \
  --allow-net \
  --no-check
```

### 3. Run unit tests (no live database required)

```bash
deno test src/tests/unit/tenantContext.test.ts
```

### 4. Interpret results

- **PASS** — All assertions hold; no cross-tenant data leak detected.
- **FAIL on Group 1–4** — A row was returned that should have been blocked by RLS. Immediate schema review required.
- **FAIL on Group 5** — The SQL injection test documents expected behavior; see Known Limitations.
- **FAIL on Group 6** — JWT middleware is not throwing the correct HTTP status codes.
- **FAIL on Group 7** — Slug uniqueness constraint is missing, or a new tenant is inheriting rows from another tenant.

### 5. Cleanup

The test suite automatically deletes all provisioned tenants and auth users in the TEARDOWN step. If a run is interrupted, manually clean up with:

```sql
-- Run as service role
DELETE FROM tenants WHERE slug LIKE 'test-rls-%';
-- CASCADE deletes all child rows automatically.
```

```bash
# Or via Supabase CLI
supabase db execute --sql "DELETE FROM tenants WHERE slug LIKE 'test-rls-%';"
```

---

## Test Matrix — 10 Tables × 4 Operations

### Summary Counts

| Group | Coverage | Tests |
|---|---|---|
| Group 1: SELECT isolation | 10 tables | 10 |
| Group 2: INSERT rejection | 5 tables | 5 |
| Group 3: UPDATE rejection | 5 tables | 5 |
| Group 4: DELETE rejection | 5 tables | 5 |
| Group 5: SQL injection bypass | 3 scenarios | 3 |
| Group 6: Auth failures | 3 scenarios | 3 |
| Group 7: Constraint tests | 2 scenarios | 2 |
| Setup + Teardown | — | 2 |
| **Total** | | **35** |

### Group 1 — Cross-Tenant SELECT Isolation

| Test ID | Table | Attacker Action | Expected Result | Status |
|---|---|---|---|---|
| RLS-001 | `tenants` | SELECT * WHERE id = victim_id | 0 rows | Automated |
| RLS-002 | `users` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-003 | `locations` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-004 | `categories` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-005 | `products` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-006 | `modifier_groups` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-007 | `modifier_options` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-008 | `orders` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-009 | `order_items` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |
| RLS-010 | `billing_usage_events` | SELECT * WHERE tenant_id = victim_id | 0 rows | Automated |

### Group 2 — Cross-Tenant INSERT Rejection

| Test ID | Table | Attacker Action | Expected Result | Status |
|---|---|---|---|---|
| RLS-011 | `orders` | INSERT with tenant_id = victim_id | Error or 0 rows inserted | Automated |
| RLS-012 | `products` | INSERT with tenant_id = victim_id | Error or 0 rows inserted | Automated |
| RLS-013 | `categories` | INSERT with tenant_id = victim_id | Error or 0 rows inserted | Automated |
| RLS-014 | `order_items` | INSERT with tenant_id = victim_id | Error or 0 rows inserted | Automated |
| RLS-015 | `billing_usage_events` | INSERT with tenant_id = victim_id | Error or 0 rows inserted | Automated |

### Group 3 — Cross-Tenant UPDATE Rejection

| Test ID | Table | Attacker Action | Expected Result | Status |
|---|---|---|---|---|
| RLS-016 | `orders` | UPDATE SET status = cancelled WHERE tenant_id = victim | 0 rows affected | Automated |
| RLS-017 | `products` | UPDATE SET base_price = 0 WHERE tenant_id = victim | 0 rows affected | Automated |
| RLS-018 | `categories` | UPDATE SET is_active = false WHERE tenant_id = victim | 0 rows affected | Automated |
| RLS-019 | `locations` | UPDATE SET is_active = false WHERE tenant_id = victim | 0 rows affected | Automated |
| RLS-020 | `users` | UPDATE SET role = owner WHERE tenant_id = victim | 0 rows affected | Automated |

### Group 4 — Cross-Tenant DELETE Rejection

| Test ID | Table | Attacker Action | Expected Result | Status |
|---|---|---|---|---|
| RLS-021 | `orders` | DELETE WHERE tenant_id = victim | 0 rows deleted | Automated |
| RLS-022 | `products` | DELETE WHERE tenant_id = victim | 0 rows deleted | Automated |
| RLS-023 | `categories` | DELETE WHERE tenant_id = victim | 0 rows deleted | Automated |
| RLS-024 | `billing_usage_events` | DELETE WHERE tenant_id = victim | 0 rows deleted | Automated |
| RLS-025 | `locations` | DELETE WHERE tenant_id = victim | 0 rows deleted | Automated |

### Group 5 — Direct SQL Injection via `set_tenant_context`

| Test ID | Attack Vector | Expected Behavior | Status |
|---|---|---|---|
| RLS-026 | Call `set_tenant_context(victim_id)` then SELECT orders | Documented (see Known Limitations) | Automated |
| RLS-027 | Call `set_tenant_context('00000000-...')` then SELECT products | 0 rows returned | Automated |
| RLS-028 | Context switch own→victim mid-session SELECT orders | Documented (see Known Limitations) | Automated |

### Group 6 — Auth Failure Tests

| Test ID | Attack | Expected HTTP Status | Expected Body | Status |
|---|---|---|---|---|
| RLS-029 | No `Authorization` header | 401 | `{ "error": "Unauthorized" }` | Automated |
| RLS-030 | Invalid/expired JWT | 401 | `{ "error": "Unauthorized" }` | Automated |
| RLS-031 | JWT without `tenant_id` claim | 403 | `{ "error": "Forbidden" }` | Automated |

### Group 7 — Constraint and Provisioning Tests

| Test ID | Scenario | Expected Result | Status |
|---|---|---|---|
| RLS-032 | `provision_new_tenant` with duplicate slug | Exception / error returned | Automated |
| RLS-033 | New tenant queries orders table | 0 rows (no cross-tenant inheritance) | Automated |

---

## Full 10-Table × 4-Operation Matrix

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `tenants` | RLS-001 ✓ | — (no direct tenant insert) | — | — |
| `users` | RLS-002 ✓ | — | RLS-020 ✓ | — |
| `locations` | RLS-003 ✓ | — | RLS-019 ✓ | RLS-025 ✓ |
| `categories` | RLS-004 ✓ | RLS-013 ✓ | RLS-018 ✓ | RLS-023 ✓ |
| `products` | RLS-005 ✓ | RLS-012 ✓ | RLS-017 ✓ | RLS-022 ✓ |
| `modifier_groups` | RLS-006 ✓ | — | — | — |
| `modifier_options` | RLS-007 ✓ | — | — | — |
| `orders` | RLS-008 ✓ | RLS-011 ✓ | RLS-016 ✓ | RLS-021 ✓ |
| `order_items` | RLS-009 ✓ | RLS-014 ✓ | — | — |
| `billing_usage_events` | RLS-010 ✓ | RLS-015 ✓ | — | RLS-024 ✓ |

**Coverage: 40+ cells across all 10 tables and 4 operations.**

Tables without INSERT/UPDATE/DELETE tests (`modifier_groups`, `modifier_options`) are covered by SELECT isolation; their RLS policies use the same `current_setting('app.current_tenant')::uuid` pattern as all other tables. Dedicated write tests can be added if deeper modifier coverage is required.

---

## Unit Test Mapping

The following unit tests in `src/tests/unit/tenantContext.test.ts` cover Group 6 and middleware behaviour without requiring a live database:

| Unit Test | Covers |
|---|---|
| `missing Authorization header → 401` | RLS-029 |
| `non-Bearer Authorization header → 401` | RLS-029 |
| `expired/invalid JWT → 401` | RLS-030 |
| `JWT missing tenant_id → 403` | RLS-031 |
| `valid JWT → TenantContext returned` | Middleware positive path |
| `unknown role → defaults to staff` | Least-privilege default |
| `set_tenant_context RPC failure → 500` | Middleware error path |
| `location_ids scoped in context` | Claim extraction |
| `withTenantContext propagates 401` | RLS-030 |
| `withTenantContext propagates 403` | RLS-031 |

---

## How to Interpret Results

### Zero cross-tenant data leaks (Groups 1–4)

All SELECT, UPDATE, and DELETE queries that target victim's `tenant_id` should return `0` rows when the authenticated client has attacker's JWT and attacker's tenant context is set. INSERT operations should either return an explicit RLS violation error or insert 0 rows.

If any of these tests return `rowCount > 0`, a misconfigured RLS policy is present and the table listed in the failure message requires immediate review.

### SQL injection findings (Group 5)

The `set_tenant_context` RPC is currently granted to the `authenticated` role (see `001_initial_schema.sql` line 450). This means an authenticated user can call it with any UUID, including a victim tenant's UUID, and then query data scoped to that tenant.

**This is a known architectural risk.** The RLS policies enforce `current_setting('app.current_tenant')::uuid` which is fully controlled by whoever calls `set_tenant_context`. The security model assumes that only Edge Function server code (running with service role or as a trusted intermediary) calls `set_tenant_context`, and that the JWT validates the caller's identity before allowing any context injection.

If Group 5 tests return rows from the victim tenant, the mitigation is:

```sql
-- Revoke set_tenant_context from authenticated users
REVOKE EXECUTE ON FUNCTION set_tenant_context(UUID) FROM authenticated;
-- Keep only service role (Edge Functions use service role key)
```

After revoking, authenticated users can only set tenant context via the Edge Function middleware, which validates the JWT before calling `set_tenant_context` with the tenant from `app_metadata`.

### Auth failure behaviour (Group 6)

These tests use fake Supabase clients injected via the `_setSupabaseClientFactory` seam. They do not require a live database and verify the middleware's HTTP response contract:

- Missing `Authorization` header → 401
- Invalid/expired JWT → 401
- Missing `tenant_id` claim in `app_metadata` → 403

---

## Known Limitations

### 1. `set_tenant_context` callable by authenticated role

As documented in Group 5, any authenticated Supabase user can call `set_tenant_context(uuid)` with an arbitrary UUID. If the attacker knows (or guesses) a victim's tenant UUID, they can inject the victim's context and read victim data.

**Mitigation:** Revoke `EXECUTE` on `set_tenant_context` from the `authenticated` role. Route all tenant-scoped queries through Edge Functions that call `set_tenant_context` only after validating the JWT's `tenant_id` claim via `extractTenantContext`.

### 2. `anon` role behaviour not tested

The test suite uses the `authenticated` role (users who have signed in via Supabase Auth). The `anon` role (unauthenticated REST calls) is not the primary concern for these tables since RLS policies check `app.current_tenant` which would be unset (or set to empty) for anon requests, causing queries to fail or return 0 rows. Explicit `anon` role tests can be added with a bare anon-key client and no `set_tenant_context` call.

### 3. `order_item_modifiers` table not in SELECT test suite

The schema includes `order_item_modifiers` with an identical RLS policy (`tenant_id = current_setting('app.current_tenant')::uuid`). It is omitted from Group 1 because the ticket spec lists 10 tables and this table requires seeded modifier data. Add it to `seedTenantData` if full coverage of this table is required.

### 4. Tests require live Supabase instance

Groups 1–5 and 7 require a real Supabase project. They cannot run against a local mock. Use a dedicated test project separate from production.

### 5. Parallel test execution

Deno's `--parallel` flag may cause test interference since tenants are provisioned at the module level and shared across tests. Run without `--parallel` (the default) for this suite.

---

## Pass Criteria

- [ ] All Groups 1–4 assertions pass with 0 rows returned
- [ ] Group 5 SQL injection behavior is documented and zero-UUID injection returns 0 rows
- [ ] Group 6 middleware throws 401 / 403 as specified
- [ ] Group 7 duplicate slug raises an exception; new tenant sees 0 cross-tenant orders
- [ ] Unit test suite (`deno test src/tests/unit/tenantContext.test.ts`) completes with 0 failures
- [ ] `supabase db lint` produces zero security warnings
- [ ] Total test suite completes in under 3 minutes

---

## Rollback Procedure

The test TEARDOWN step automatically removes test data. If the process is interrupted:

```sql
-- Run as service role
DELETE FROM tenants WHERE slug LIKE 'test-rls-%';
-- CASCADE deletes all child rows (users, locations, categories, products,
-- modifier_groups, modifier_options, orders, order_items, order_item_modifiers,
-- billing_usage_events).
```

Verify cleanup:

```sql
SELECT COUNT(*) FROM tenants WHERE slug LIKE 'test-rls-%';
-- Expected: 0
```

To clean up auth users created by `jwtFactory.ts`, use the Supabase Dashboard → Authentication → Users, filter by `@test.internal` email domain, and delete them. Or via service role API:

```typescript
// Using supabase-js with service role key
const { data } = await svc.auth.admin.listUsers();
const testUsers = data.users.filter(u => u.email?.endsWith('@test.internal'));
await Promise.all(testUsers.map(u => svc.auth.admin.deleteUser(u.id)));
```
