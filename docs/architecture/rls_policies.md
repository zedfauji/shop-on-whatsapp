# RLS Policies Reference
*Project Tapatío Cloud*

---

## How RLS Works in This System

Row Level Security is enabled on **all 11 tables**. Every query is implicitly filtered by the current tenant context, which is set at the start of each request transaction:

```sql
-- Set once per request, transaction-scoped (expires on COMMIT/ROLLBACK)
SELECT set_config('app.current_tenant', '{{tenant_uuid}}', true);
```

The `true` argument makes this a **local setting** — it is automatically cleared when the transaction ends, preventing context leakage between requests.

---

## Policy Inventory

### Table: `tenants`

```sql
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

-- Tenant can only see and modify their own row
CREATE POLICY "tenants_self_isolation" ON tenants
  USING (id = current_setting('app.current_tenant')::uuid);
```

> **Note:** Tenants cannot see other tenants exist. The `tenants` table appears to have exactly 1 row from any authenticated perspective.

---

### Table: `users`

```sql
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_tenant_isolation" ON users
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

Staff users can only see other users within their own tenant. Cross-tenant user enumeration is impossible.

---

### Table: `locations`

```sql
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "locations_tenant_isolation" ON locations
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `categories`

```sql
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "categories_tenant_isolation" ON categories
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

Self-referencing `parent_id` FK is still constrained by RLS — a category's parent must belong to the same tenant (enforced because the parent_id lookup is also RLS-filtered).

---

### Table: `products`

```sql
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "products_tenant_isolation" ON products
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `modifier_groups`

```sql
ALTER TABLE modifier_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "modifier_groups_tenant_isolation" ON modifier_groups
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `modifier_options`

```sql
ALTER TABLE modifier_options ENABLE ROW LEVEL SECURITY;

CREATE POLICY "modifier_options_tenant_isolation" ON modifier_options
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `orders`

```sql
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "orders_tenant_isolation" ON orders
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

This policy applies to both staff reads and the public `create-order` Edge Function. The Edge Function sets the tenant context from `tenant_slug` → `tenant_id` lookup before inserting.

---

### Table: `order_items`

```sql
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_items_tenant_isolation" ON order_items
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `order_item_modifiers`

```sql
ALTER TABLE order_item_modifiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_item_modifiers_tenant_isolation" ON order_item_modifiers
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

### Table: `billing_usage_events`

```sql
ALTER TABLE billing_usage_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "billing_usage_events_tenant_isolation" ON billing_usage_events
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

## Public / Unauthenticated Access

The customer storefront (`/[slug]`) requires read access to `tenants`, `categories`, `products`, `modifier_groups`, and `modifier_options` without a user JWT.

For these tables, an additional **public read policy** is applied (storefront-only):

```sql
-- Applied on tables needed for unauthenticated storefront rendering
CREATE POLICY "products_public_read" ON products
  FOR SELECT
  USING (
    is_active = TRUE
    AND tenant_id = (
      SELECT id FROM tenants
      WHERE slug = current_setting('app.current_tenant', TRUE)::text
      AND is_active = TRUE
    )
  );
```

The `app.current_tenant` for public requests is set from the URL slug via the Edge Function middleware — not from a JWT — using the service role's privilege to set the context before the query runs.

> **Security note:** Public policies only allow `SELECT`, and only on `is_active = TRUE` rows. INSERT/UPDATE/DELETE on these tables still requires an authenticated session with a valid `tenant_id` JWT claim.

---

## Policy Verification Query

Use this query to confirm RLS is active on all tables:

```sql
SELECT
  tablename,
  rowsecurity AS rls_enabled,
  (SELECT COUNT(*) FROM pg_policies WHERE tablename = t.tablename) AS policy_count
FROM pg_tables t
WHERE schemaname = 'public'
ORDER BY tablename;
```

**Expected output:** All 11 tables show `rls_enabled = true` and `policy_count >= 1`.

---

## Common Failure Modes

| Symptom | Root Cause | Fix |
|---------|-----------|-----|
| All queries return 0 rows | `app.current_tenant` not set before query | Ensure `withTenantContext()` middleware wraps all handlers |
| Cross-tenant data visible | RLS not enabled on table | `ALTER TABLE x ENABLE ROW LEVEL SECURITY` |
| 403 on valid request | `current_setting('app.current_tenant')` returns `''` | Check JWT claim extraction in `auth.ts` |
| Policy infinite loop | Policy references same table via subquery | Use `security definer` function with `BYPASS RLS` for lookup |

---

## Service Role Bypass

The Supabase **service role key** has `BYPASSRLS` privilege and ignores all policies. It is used only in:

1. `provision_new_tenant()` function (`SECURITY DEFINER`) — to insert tenant bootstrap data before the tenant context exists
2. GitHub Actions CI/CD — for running migrations
3. Test setup/teardown — for seeding and cleaning test data

**The service role key is never sent to or stored on the client.**
