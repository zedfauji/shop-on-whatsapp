# Security Hardening — Testing Guide

**Ticket:** SEC-02-001
**Migration:** `supabase/migrations/002_security_hardening.sql`
**Sprint:** 2
**Date:** 2026-03-26

---

## What Was Changed and Why

### 1. Revoke `set_tenant_context` from `authenticated` and `anon` roles

**The problem:** `set_tenant_context(UUID)` was granted to the `authenticated` and `anon` roles in the initial schema (migration 001). This meant any authenticated Supabase client — including end-user browser sessions — could call this function directly with an arbitrary tenant UUID, overriding the RLS session variable `app.current_tenant`. This effectively allowed a user to read or write data belonging to any other tenant, bypassing all Row Level Security isolation.

**The fix:** EXECUTE is revoked from `authenticated` and `anon`. Only `service_role` retains the grant. Edge Functions run with the Supabase service key (which maps to `service_role`) and continue to work. No client-side JWT token can invoke the function.

### 2. Add `wasender_session_id` column to `locations`

Sprint 1 tech debt item. The `locations` table now carries a nullable `TEXT` column `wasender_session_id` to store the WaSender session identifier for the WhatsApp number assigned to each location. This enables the message-routing layer to look up the correct session without a separate config table.

### 3. `orders.payment_method` — ensure `'card'` is a valid value

The `orders_payment_method_check` constraint (or the underlying ENUM type) is updated to explicitly include `'card'` as a valid payment method. This unblocks ticket ALPHA-02-002 (card payment flow). In the current schema the column is a PostgreSQL ENUM that already includes `'card'`; the DROP/ADD constraint statements in the migration are a safety net for any future TEXT-column migration path.

---

## How to Verify

### Verify grant removal

Run this query against your Supabase project (SQL editor or psql):

```sql
SELECT grantee, routine_name, privilege_type
FROM information_schema.role_routine_grants
WHERE routine_name = 'set_tenant_context';
```

**Expected result after migration:**

| grantee      | routine_name       | privilege_type |
|--------------|--------------------|----------------|
| service_role | set_tenant_context | EXECUTE        |

The rows for `authenticated` and `anon` must be absent.

### Verify `locations.wasender_session_id` column exists

```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'locations'
  AND column_name = 'wasender_session_id';
```

**Expected result:**

| column_name          | data_type | is_nullable |
|----------------------|-----------|-------------|
| wasender_session_id  | text      | YES         |

### Verify `orders_payment_method_check` constraint

```sql
SELECT conname, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conname = 'orders_payment_method_check';
```

**Expected result:** The constraint definition should include `'card'` in the list of allowed values (if the column is TEXT-based). If the column is an ENUM type, verify the enum labels instead:

```sql
SELECT enumlabel
FROM pg_enum
JOIN pg_type ON pg_enum.enumtypid = pg_type.oid
WHERE pg_type.typname = 'payment_method'
ORDER BY enumsortorder;
```

Expected labels: `card`, `spei`, `oxxo`, `cash`, `bank_transfer`.

---

## Security Test: Confirm `authenticated` Cannot Call `set_tenant_context`

### Setup

You need a valid Supabase JWT for an authenticated user (not the service key).

### Test via Supabase client (JavaScript)

```js
const { error } = await supabase.rpc('set_tenant_context', {
  p_tenant_id: '<any-valid-uuid>'
});

console.log(error);
// Expected: { code: '42501', message: 'permission denied for function set_tenant_context' }
```

### Test via psql as `authenticated` role

```sql
-- Simulate the authenticated role
SET ROLE authenticated;

SELECT set_tenant_context('00000000-0000-0000-0000-000000000001'::uuid);
-- Expected: ERROR: permission denied for function set_tenant_context
```

### Test via psql as `service_role` (should still work)

```sql
SET ROLE service_role;

SELECT set_tenant_context('00000000-0000-0000-0000-000000000001'::uuid);
-- Expected: (no rows / void) — success
```

---

## Regression Check

After applying the migration, run the full Edge Function test suite to confirm that tenant context is still being set correctly via the service-key path:

1. `POST /functions/v1/create-order` — should resolve tenant context and create an order successfully.
2. `POST /functions/v1/process-payment` — should resolve tenant context without error.
3. Any authenticated API call that does NOT invoke `set_tenant_context` directly should continue to work normally.

---

## Rollback

If the migration needs to be rolled back:

```sql
-- Restore original grants (matches 001_initial_schema.sql)
GRANT EXECUTE ON FUNCTION set_tenant_context(UUID) TO authenticated, anon;

-- Remove wasender_session_id if needed
ALTER TABLE locations DROP COLUMN IF EXISTS wasender_session_id;

-- Restore original constraint (drop the updated one; original schema used ENUM so no CHECK existed)
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
```
