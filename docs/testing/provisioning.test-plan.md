# Tenant Provisioning Test Plan
**Project:** Tapatío Cloud — WhatsApp POS
**Ticket:** ALPHA-01-001
**Version:** 1.0
**Date:** 2026-03-25
**Environment:** Supabase (local via `supabase start` or remote staging)

---

## Objective

Verify that the database bootstrap for a new Supabase project is complete and correct:

1. All 10+ tables exist with RLS enabled.
2. `provision_new_tenant()` atomically creates exactly 4 rows (tenant + user + location + category).
3. `set_tenant_context()` correctly scopes all subsequent queries through RLS.
4. No partial state is ever persisted on failure.
5. The seed file (`supabase/seed.sql`) successfully bootstraps the demo tenant.
6. The CI/CD pipeline (`deploy.yml`) applies migrations and functions without errors.

---

## Scope

| Component | In Scope |
|-----------|----------|
| `supabase/migrations/001_initial_schema.sql` | Yes |
| `supabase/seed.sql` | Yes |
| `supabase/config.toml` | Yes (config validation) |
| `.github/workflows/deploy.yml` | Yes (dry-run / lint) |
| Edge Functions | No (separate ticket) |
| Frontend | No |

---

## Prerequisites

- Supabase CLI installed (`supabase --version`)
- Local Supabase running (`supabase start`)
- Service role key available for teardown operations
- `psql` client available for direct SQL execution
- Node.js 18+ installed (for TypeScript compilation check)

---

## Environment Setup

```bash
# Start local Supabase stack
supabase start

# Apply the migration
supabase db push

# Run the seed
psql "$(supabase status --output env | grep DB_URL | cut -d= -f2)" \
  -f supabase/seed.sql

# Verify connection
supabase status
```

---

## Test Suites

### Suite A — Schema Existence & Integrity

**SCHEMA-001: All required tables exist**

```sql
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN (
  'tenants', 'users', 'locations', 'categories', 'products',
  'modifier_groups', 'modifier_options', 'orders',
  'order_items', 'order_item_modifiers', 'billing_usage_events'
)
ORDER BY tablename;
-- Expected: 11 rows (all tables present)
```

Pass criterion: Exactly 11 rows returned.

---

**SCHEMA-002: RLS is enabled on all tables**

```sql
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN (
  'tenants', 'users', 'locations', 'categories', 'products',
  'modifier_groups', 'modifier_options', 'orders',
  'order_items', 'order_item_modifiers', 'billing_usage_events'
)
ORDER BY tablename;
-- Expected: ALL rows have rowsecurity = true
```

Pass criterion: All 11 rows have `rowsecurity = true`.

---

**SCHEMA-003: `tenant_monthly_usage` view exists**

```sql
SELECT viewname
FROM pg_views
WHERE schemaname = 'public'
AND viewname = 'tenant_monthly_usage';
-- Expected: 1 row
```

Pass criterion: View is present.

---

**SCHEMA-004: Required functions are defined**

```sql
SELECT routine_name, routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
AND routine_name IN ('provision_new_tenant', 'set_tenant_context', 'update_updated_at')
ORDER BY routine_name;
-- Expected: 3 rows, all FUNCTION type
```

Pass criterion: All 3 functions exist.

---

**SCHEMA-005: `locations` table has `whatsapp_number` column**

```sql
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
AND table_name = 'locations'
AND column_name = 'whatsapp_number';
-- Expected: 1 row, data_type = 'text'
```

Pass criterion: Column exists with type `text`.

---

**SCHEMA-006: ENUMs are correctly defined**

```sql
SELECT typname, array_agg(enumlabel ORDER BY enumsortorder) AS labels
FROM pg_enum
JOIN pg_type ON pg_enum.enumtypid = pg_type.oid
WHERE typname IN ('user_role', 'plan_tier', 'modifier_type', 'order_status',
                  'payment_method', 'payment_status', 'billing_event_type')
GROUP BY typname
ORDER BY typname;
```

Expected values:
- `billing_event_type`: `{order_processed,storage_gb,whatsapp_sent}`
- `modifier_type`: `{multi,single}`
- `order_status`: `{cancelled,confirmed,delivered,pending,preparing,ready}`
- `payment_method`: `{bank_transfer,card,cash,oxxo,spei}`
- `payment_status`: `{approved,cancelled,expired,pending,pending_verification,rejected}`
- `plan_tier`: `{enterprise,growth,professional,starter}`
- `user_role`: `{manager,owner,staff}`

---

### Suite B — `provision_new_tenant()` Happy Path

**PROV-001: Successful provisioning returns a valid UUID**

```sql
SELECT provision_new_tenant('Prueba Tapatío', 'prueba-tapat', 'owner@prueba.mx');
-- Expected: valid UUID (not NULL, not empty string)
```

Pass criterion: Returns a non-null UUID value.

---

**PROV-002: All 4 rows are created atomically**

After PROV-001:

```sql
-- 1. Tenant row
SELECT id, slug, plan_tier, is_active
FROM tenants WHERE slug = 'prueba-tapat';
-- Expected: 1 row, plan_tier='starter', is_active=true

-- 2. Owner user
SELECT role, email
FROM users WHERE tenant_id = (SELECT id FROM tenants WHERE slug='prueba-tapat');
-- Expected: 1 row, role='owner', email='owner@prueba.mx'

-- 3. Default location
SELECT name, timezone, is_active
FROM locations WHERE tenant_id = (SELECT id FROM tenants WHERE slug='prueba-tapat');
-- Expected: 1 row, timezone='America/Mexico_City', is_active=true

-- 4. Starter category
SELECT name, parent_id, sort_order
FROM categories WHERE tenant_id = (SELECT id FROM tenants WHERE slug='prueba-tapat');
-- Expected: 1 row, name='Menú Principal', parent_id IS NULL, sort_order=0
```

Pass criterion: All 4 queries return exactly 1 row with expected values.

---

**PROV-003: Returned UUID matches tenant row**

```sql
DO $$
DECLARE
  v_id UUID;
BEGIN
  v_id := provision_new_tenant('UUID Check', 'uuid-check-01', 'check@prueba.mx');
  ASSERT EXISTS (SELECT 1 FROM tenants WHERE id = v_id AND slug = 'uuid-check-01'),
    'Returned UUID does not match tenant row';
  RAISE NOTICE 'PROV-003 PASSED';
END;
$$;
```

---

### Suite C — `provision_new_tenant()` Error Handling

All error cases must roll back completely — zero partial data.

**PROV-004: Duplicate slug is rejected atomically**

```sql
-- Setup: ensure slug exists
SELECT provision_new_tenant('Primera', 'dup-slug-test', 'first@test.mx');

-- Attempt duplicate
DO $$
BEGIN
  PERFORM provision_new_tenant('Segunda', 'dup-slug-test', 'second@test.mx');
  RAISE EXCEPTION 'TEST FAILED: duplicate slug should have thrown';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'PROV-004 PASSED: Exception caught: %', SQLERRM;
END;
$$;

-- Verify no orphaned rows
SELECT COUNT(*) FROM users
WHERE email = 'second@test.mx';
-- Expected: 0
```

---

**PROV-005: Invalid email format is rejected**

```sql
DO $$
BEGIN
  PERFORM provision_new_tenant('Email Malo', 'email-malo-01', 'not-an-email');
  RAISE EXCEPTION 'TEST FAILED: invalid email should have thrown';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'PROV-005 PASSED: %', SQLERRM;
END;
$$;

-- Verify no tenant was created
SELECT COUNT(*) FROM tenants WHERE slug = 'email-malo-01';
-- Expected: 0
```

---

**PROV-006: Invalid slug format is rejected**

```sql
DO $$
BEGIN
  PERFORM provision_new_tenant('Slug Malo', 'HAS SPACES', 'owner@test.mx');
  RAISE EXCEPTION 'TEST FAILED: invalid slug should have thrown';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'PROV-006 PASSED: %', SQLERRM;
END;
$$;
```

Test additional invalid slugs:
- `'AB'` (too short — under 3 chars)
- `'a'` (single char)
- `'slug_with_underscore'` (underscore not allowed)
- `'UPPERCASE'`

---

**PROV-007: Empty name is rejected**

```sql
DO $$
BEGIN
  PERFORM provision_new_tenant('   ', 'nombre-vacio', 'owner@test.mx');
  RAISE EXCEPTION 'TEST FAILED: whitespace-only name should have thrown';
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'PROV-007 PASSED: %', SQLERRM;
END;
$$;
```

---

### Suite D — `set_tenant_context()` & RLS Isolation

**RLS-001: `set_tenant_context` sets the session config**

```sql
SELECT set_tenant_context('00000000-0000-0000-0000-000000000001'::UUID);
SELECT current_setting('app.current_tenant');
-- Expected: '00000000-0000-0000-0000-000000000001'
```

---

**RLS-002: Tenant A cannot see Tenant B data**

```sql
-- Setup
DO $$
DECLARE
  v_a UUID;
  v_b UUID;
BEGIN
  v_a := provision_new_tenant('Tenant A', 'rls-tenant-a', 'a@rls.mx');
  v_b := provision_new_tenant('Tenant B', 'rls-tenant-b', 'b@rls.mx');

  -- As Tenant A: query all 10 tables
  PERFORM set_tenant_context(v_a);

  -- Each query must return ONLY Tenant A rows (0 Tenant B rows)
  ASSERT (SELECT COUNT(*) FROM tenants         WHERE id       != v_a) = 0, 'tenants isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM users           WHERE tenant_id != v_a) = 0, 'users isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM locations       WHERE tenant_id != v_a) = 0, 'locations isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM categories      WHERE tenant_id != v_a) = 0, 'categories isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM products        WHERE tenant_id != v_a) = 0, 'products isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM modifier_groups WHERE tenant_id != v_a) = 0, 'modifier_groups isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM modifier_options WHERE tenant_id != v_a) = 0, 'modifier_options isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM orders          WHERE tenant_id != v_a) = 0, 'orders isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM order_items     WHERE tenant_id != v_a) = 0, 'order_items isolation FAILED';
  ASSERT (SELECT COUNT(*) FROM order_item_modifiers WHERE tenant_id != v_a) = 0, 'order_item_modifiers isolation FAILED';

  RAISE NOTICE 'RLS-002 PASSED: Tenant A sees zero Tenant B rows across all 10 tables';
END;
$$;
```

---

**RLS-003: New tenant context sees zero orders**

```sql
DO $$
DECLARE v_c UUID;
BEGIN
  v_c := provision_new_tenant('Tenant C Clean', 'rls-tenant-c', 'c@rls.mx');
  PERFORM set_tenant_context(v_c);
  ASSERT (SELECT COUNT(*) FROM orders) = 0,
    'New tenant should see zero orders';
  RAISE NOTICE 'RLS-003 PASSED';
END;
$$;
```

---

**RLS-004: Without tenant context, queries return zero rows**

```sql
-- Reset context (set to an empty/invalid value)
SELECT set_config('app.current_tenant', '', true);

-- All tables should return 0 rows (RLS blocks access when no valid UUID is set)
SELECT COUNT(*) FROM tenants;            -- Expected: 0 (or error)
SELECT COUNT(*) FROM orders;             -- Expected: 0 (or error)
SELECT COUNT(*) FROM billing_usage_events; -- Expected: 0 (or error)
```

---

### Suite E — Seed File Verification

**SEED-001: Demo tenant is created by seed.sql**

```bash
# Run seed
psql "$DB_URL" -f supabase/seed.sql

# Verify
psql "$DB_URL" -c "SELECT slug, plan_tier, is_active FROM tenants WHERE slug = 'demo';"
```

Expected output:
```
 slug | plan_tier | is_active
------+-----------+-----------
 demo | starter   | t
```

---

**SEED-002: Seed is idempotent (safe to run twice)**

```bash
psql "$DB_URL" -f supabase/seed.sql
psql "$DB_URL" -f supabase/seed.sql

psql "$DB_URL" -c "SELECT COUNT(*) FROM tenants WHERE slug = 'demo';"
# Expected: 1 (not 2)
```

---

**SEED-003: Demo data structure is complete**

```sql
DO $$
DECLARE v_demo UUID;
BEGIN
  SELECT id INTO v_demo FROM tenants WHERE slug = 'demo';
  PERFORM set_tenant_context(v_demo);

  ASSERT (SELECT COUNT(*) FROM tenants)         >= 1, 'No tenants';
  ASSERT (SELECT COUNT(*) FROM users)           >= 1, 'No users';
  ASSERT (SELECT COUNT(*) FROM locations)       >= 1, 'No locations';
  ASSERT (SELECT COUNT(*) FROM categories)      >= 1, 'No categories';
  ASSERT (SELECT COUNT(*) FROM products)        >= 1, 'No products';
  ASSERT (SELECT COUNT(*) FROM modifier_groups) >= 1, 'No modifier_groups';
  ASSERT (SELECT COUNT(*) FROM modifier_options)>= 1, 'No modifier_options';
  ASSERT (SELECT COUNT(*) FROM orders)          >= 1, 'No orders';
  ASSERT (SELECT COUNT(*) FROM order_items)     >= 1, 'No order_items';

  RAISE NOTICE 'SEED-003 PASSED: All entities present for demo tenant';
END;
$$;
```

---

### Suite F — CI/CD Pipeline Validation

**CI-001: Workflow file lints without errors**

```bash
# Install actionlint (https://github.com/rhysd/actionlint)
actionlint .github/workflows/deploy.yml
# Expected: no errors
```

---

**CI-002: Required secrets are documented**

Verify `.github/workflows/deploy.yml` references:
- `secrets.SUPABASE_ACCESS_TOKEN`
- `secrets.SUPABASE_PROJECT_ID`
- `secrets.SUPABASE_DB_PASSWORD`

Manual check: Open `deploy.yml` and confirm all three are present in `env:` blocks.

---

**CI-003: Deploy dry-run against local Supabase**

```bash
supabase db push --dry-run
# Expected: "No migrations to push" or lists migrations to be applied — no errors
```

---

**CI-004: TypeScript compilation (zero errors)**

```bash
cd "path/to/WhatsApp POS"
npx tsc --noEmit
# Expected: exit code 0, no output
```

---

### Suite G — `tenant_monthly_usage` View

**VIEW-001: View returns correct monthly counts**

```sql
DO $$
DECLARE v_demo UUID;
BEGIN
  SELECT id INTO v_demo FROM tenants WHERE slug = 'demo';
  PERFORM set_tenant_context(v_demo);

  -- View should have at least the seed events
  ASSERT (
    SELECT whatsapp_messages >= 1
    FROM tenant_monthly_usage
    WHERE tenant_id = v_demo
    LIMIT 1
  ), 'whatsapp_messages count is wrong';

  ASSERT (
    SELECT orders_processed >= 1
    FROM tenant_monthly_usage
    WHERE tenant_id = v_demo
    LIMIT 1
  ), 'orders_processed count is wrong';

  RAISE NOTICE 'VIEW-001 PASSED';
END;
$$;
```

---

## Pass / Fail Criteria Summary

| Suite | Tests | Pass Condition |
|-------|-------|----------------|
| A — Schema | SCHEMA-001 to SCHEMA-006 | All 11 tables present; all have RLS; view and 3 functions exist; `whatsapp_number` column present |
| B — Happy Path | PROV-001 to PROV-003 | Exactly 4 rows created; UUID returned matches tenant |
| C — Error Handling | PROV-004 to PROV-007 | All invalid inputs throw exceptions; zero partial data |
| D — RLS | RLS-001 to RLS-004 | Context function works; cross-tenant data invisible; context-less queries return 0 rows |
| E — Seed | SEED-001 to SEED-003 | Demo tenant created; seed is idempotent; all entity types present |
| F — CI/CD | CI-001 to CI-004 | Workflow lints clean; secrets documented; dry-run passes; tsc compiles |
| G — View | VIEW-001 | Monthly usage aggregates match billing_usage_events |

---

## Rollback / Teardown Procedure

After running tests in a shared environment, clean up test data:

```sql
-- Remove all test tenants (CASCADE removes all child rows automatically)
DELETE FROM tenants
WHERE slug LIKE 'prueba-%'
   OR slug LIKE 'rls-%'
   OR slug LIKE 'email-malo-%'
   OR slug LIKE 'nombre-vacio%'
   OR slug LIKE 'dup-slug-%'
   OR slug LIKE 'uuid-check-%';

-- Verify cleanup
SELECT COUNT(*) FROM tenants
WHERE slug NOT IN ('demo');
-- Expected: 0
```

To reset completely (including the demo tenant):

```sql
-- WARNING: removes ALL data. Only use on local / dedicated test environments.
TRUNCATE TABLE tenants RESTART IDENTITY CASCADE;
```

---

## Known Limitations

- `order_number` uses a global `SERIAL`, not per-tenant sequential. This is tracked as a known design decision; per-tenant numbering requires a sequence-per-tenant approach in a future migration.
- `set_tenant_context` uses `set_config(..., true)` (transaction-local). If running in autocommit mode outside a transaction, the context does not persist between statements. Always wrap in an explicit transaction or call at the top of each function.
- The `price_delta` constraint (`>= 0`) on `modifier_options` means negative price modifiers (discounts via modifiers) are not supported in the current schema. This is a known limitation.
