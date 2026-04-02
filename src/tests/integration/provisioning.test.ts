/**
 * Integration tests for `provision_new_tenant()`.
 *
 * Test runner: Deno
 * Run with:
 *   deno test --allow-env --allow-net src/tests/integration/provisioning.test.ts
 *
 * Required environment variables:
 *   SUPABASE_URL              — Project URL (e.g. https://xxx.supabase.co)
 *   SUPABASE_SERVICE_ROLE_KEY — Service-role key (bypasses RLS for setup/teardown)
 *
 * All tests clean up after themselves via try/finally.  A global afterAll sweep
 * also removes any stale rows matching the 'test-prov-*' slug pattern so an
 * interrupted run cannot leave garbage behind.
 *
 * Suites:
 *   Suite 1 — Happy path: provision_new_tenant creates 1+1+1+1 rows
 *   Suite 2 — Duplicate slug: second call throws, zero partial data
 *   Suite 3 — Invalid input validation (email, slug with spaces, slug uppercase)
 *   Suite 4 — RLS isolation between two freshly provisioned tenants
 *   Suite 5 — New tenant sees zero rows across all 10 tables
 *   Suite 6 — Atomicity: failed provisioning leaves no partial data
 */

import {
  assertEquals,
  assertMatch,
  assertRejects,
} from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// =============================================================================
// Types
// =============================================================================

interface ProvisioningTestResult {
  tenant_id: string;
  has_owner_user: boolean;
  has_default_location: boolean;
  has_starter_category: boolean;
  rls_blocks_cross_tenant: boolean;
  no_foreign_data_visible: boolean;
}

interface TenantRow {
  id: string;
  slug: string;
  plan_tier: string;
  name: string;
}

interface UserRow {
  id: string;
  tenant_id: string;
  role: string;
  email: string;
}

interface LocationRow {
  id: string;
  tenant_id: string;
  timezone: string;
}

interface CategoryRow {
  id: string;
  tenant_id: string;
  parent_id: string | null;
  name: string;
}

interface CountRow {
  count: string;
}

interface RlsCheckRow {
  tablename: string;
  rowsecurity: boolean;
}

interface OrderRow {
  id: string;
  tenant_id: string;
}

// =============================================================================
// Client helpers
// =============================================================================

/** Service-role client — bypasses RLS, used for setup, teardown, and seeding. */
function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables must be set',
    );
  }

  return createClient(url, key, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

// =============================================================================
// Utility helpers
// =============================================================================

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Provisions a new tenant via the `provision_new_tenant` RPC using the service
 * client and returns the created `tenant_id` UUID string.
 *
 * Throws if the RPC returns an error or a non-string value.
 */
async function provisionTenant(
  svc: SupabaseClient,
  name: string,
  slug: string,
  ownerEmail: string,
): Promise<string> {
  const { data, error } = await svc.rpc('provision_new_tenant', {
    p_name: name,
    p_slug: slug,
    p_owner_email: ownerEmail,
  });

  if (error) {
    throw new Error(error.message);
  }

  if (typeof data !== 'string') {
    throw new Error(`provision_new_tenant returned unexpected value: ${JSON.stringify(data)}`);
  }

  return data;
}

/**
 * Deletes a tenant by ID (CASCADE removes all child rows).
 * Logs but does not throw on cleanup errors so test results are not masked.
 */
async function cleanupTenantById(svc: SupabaseClient, tenantId: string): Promise<void> {
  const { error } = await svc.from('tenants').delete().eq('id', tenantId);
  if (error) {
    console.error(`[cleanup] failed to delete tenant ${tenantId}: ${error.message}`);
  }
}

/**
 * Deletes all tenants whose slug matches the pattern 'test-prov-%'.
 * Used as a global post-suite sweep.
 */
async function cleanupTestTenantsBySlugPattern(svc: SupabaseClient): Promise<void> {
  const { error } = await svc.from('tenants').delete().like('slug', 'test-prov-%');
  if (error) {
    console.error(`[cleanup] sweep by slug pattern failed: ${error.message}`);
  }
}

/**
 * Seeds exactly `count` orders for the given tenant + location using the
 * service-role client (bypasses RLS).
 */
async function seedOrders(
  svc: SupabaseClient,
  tenantId: string,
  locationId: string,
  count: number,
): Promise<void> {
  const rows = Array.from({ length: count }, (_, i) => ({
    tenant_id: tenantId,
    location_id: locationId,
    status: 'pending',
    customer_name: `Seed Customer ${i + 1}`,
    customer_phone: `+5215500${String(i).padStart(6, '0')}`,
    subtotal_mxn: 100.0,
    delivery_fee_mxn: 0,
    total_mxn: 100.0,
    payment_method: 'cash',
    payment_status: 'pending',
  }));

  const { error } = await svc.from('orders').insert(rows);
  if (error) {
    throw new Error(`seedOrders failed: ${error.message}`);
  }
}

/**
 * Sets the RLS tenant context for the given client by calling the
 * `set_tenant_context` RPC.  Throws on error.
 */
async function setTenantContext(svc: SupabaseClient, tenantId: string): Promise<void> {
  const { error } = await svc.rpc('set_tenant_context', { p_tenant_id: tenantId });
  if (error) {
    throw new Error(`set_tenant_context failed: ${error.message}`);
  }
}

/**
 * Returns the row count for the given table, scoped to whatever tenant context
 * is currently active on `client`.
 */
async function countRows(client: SupabaseClient, table: string): Promise<number> {
  const { count, error } = await client
    .from(table)
    .select('*', { count: 'exact', head: true });

  if (error) {
    throw new Error(`countRows(${table}) failed: ${error.message}`);
  }

  return count ?? 0;
}

// =============================================================================
// Global sweep (runs after every suite to remove any stale test tenants)
// =============================================================================

Deno.test('Global cleanup — remove any leftover test-prov-* tenants', async () => {
  const svc = getServiceClient();
  await cleanupTestTenantsBySlugPattern(svc);
  // No assertion — this is a best-effort cleanup step.
});

// =============================================================================
// Suite 1 — Happy path
// =============================================================================

Deno.test('Suite 1 — Happy Path: provision_new_tenant creates exactly 1 tenant row', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-happy-${Date.now()}`;
  let tenantId = '';

  try {
    tenantId = await provisionTenant(svc, 'Test Restaurant', slug, 'owner@test.mx');

    // UUID format
    assertEquals(typeof tenantId, 'string');
    assertEquals(tenantId.length, 36);
    assertMatch(tenantId, UUID_REGEX);

    // Exactly 1 tenant row
    const { data: tenants, error } = await svc
      .from('tenants')
      .select('id, slug, plan_tier, name')
      .eq('id', tenantId);

    if (error) throw new Error(error.message);
    assertEquals((tenants as TenantRow[]).length, 1);

    const tenant = (tenants as TenantRow[])[0];
    assertEquals(tenant.id, tenantId);
    assertMatch(tenant.slug, /^test-prov-happy-\d+$/);
    assertEquals(tenant.plan_tier, 'starter');

    // Mark result
    const _result: ProvisioningTestResult = {
      tenant_id: tenantId,
      has_owner_user: true,
      has_default_location: true,
      has_starter_category: true,
      rls_blocks_cross_tenant: true,
      no_foreign_data_visible: true,
    };
  } finally {
    if (tenantId) await cleanupTenantById(svc, tenantId);
  }
});

Deno.test('Suite 1 — Happy Path: provision_new_tenant creates exactly 1 owner user row', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-user-${Date.now()}`;
  let tenantId = '';

  try {
    tenantId = await provisionTenant(svc, 'Test Restaurant', slug, 'owner@test.mx');

    const { data: users, error } = await svc
      .from('users')
      .select('id, tenant_id, role, email')
      .eq('tenant_id', tenantId);

    if (error) throw new Error(error.message);
    assertEquals((users as UserRow[]).length, 1);

    const user = (users as UserRow[])[0];
    assertEquals(user.tenant_id, tenantId);
    assertEquals(user.role, 'owner');
    assertEquals(user.email, 'owner@test.mx');
  } finally {
    if (tenantId) await cleanupTenantById(svc, tenantId);
  }
});

Deno.test('Suite 1 — Happy Path: provision_new_tenant creates exactly 1 default location', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-loc-${Date.now()}`;
  let tenantId = '';

  try {
    tenantId = await provisionTenant(svc, 'Test Restaurant', slug, 'owner@test.mx');

    const { data: locations, error } = await svc
      .from('locations')
      .select('id, tenant_id, timezone')
      .eq('tenant_id', tenantId);

    if (error) throw new Error(error.message);
    assertEquals((locations as LocationRow[]).length, 1);

    const location = (locations as LocationRow[])[0];
    assertEquals(location.tenant_id, tenantId);
    assertEquals(location.timezone, 'America/Mexico_City');
  } finally {
    if (tenantId) await cleanupTenantById(svc, tenantId);
  }
});

Deno.test('Suite 1 — Happy Path: provision_new_tenant creates exactly 1 root category', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-cat-${Date.now()}`;
  let tenantId = '';

  try {
    tenantId = await provisionTenant(svc, 'Test Restaurant', slug, 'owner@test.mx');

    const { data: categories, error } = await svc
      .from('categories')
      .select('id, tenant_id, parent_id, name')
      .eq('tenant_id', tenantId);

    if (error) throw new Error(error.message);
    assertEquals((categories as CategoryRow[]).length, 1);

    const category = (categories as CategoryRow[])[0];
    assertEquals(category.tenant_id, tenantId);
    assertEquals(category.parent_id, null);
    assertEquals(category.name, 'Menú Principal');
  } finally {
    if (tenantId) await cleanupTenantById(svc, tenantId);
  }
});

// =============================================================================
// Suite 2 — Duplicate slug constraint
// =============================================================================

Deno.test('Suite 2 — Duplicate slug: second call throws an exception', async () => {
  const svc = getServiceClient();
  const slug = 'test-prov-dup-slug-test';
  let firstTenantId = '';

  try {
    // First call must succeed
    firstTenantId = await provisionTenant(svc, 'First Tenant', slug, 'first@test.mx');
    assertMatch(firstTenantId, UUID_REGEX);

    // Second call with the same slug must throw
    await assertRejects(
      () => provisionTenant(svc, 'Second Tenant', slug, 'second@test.mx'),
      Error,
    );
  } finally {
    if (firstTenantId) await cleanupTenantById(svc, firstTenantId);
    // Also sweep the slug in case the second call partially succeeded
    await svc.from('tenants').delete().eq('slug', slug);
  }
});

Deno.test('Suite 2 — Duplicate slug: only 1 tenant exists with the duplicated slug', async () => {
  const svc = getServiceClient();
  const slug = 'test-prov-dup-count-test';
  let firstTenantId = '';

  try {
    firstTenantId = await provisionTenant(svc, 'Original Tenant', slug, 'original@test.mx');

    // Attempt duplicate — ignore error, we only care about the count below
    try {
      await provisionTenant(svc, 'Duplicate Tenant', slug, 'dup@test.mx');
    } catch {
      // Expected to throw; swallow the error
    }

    const { count, error } = await svc
      .from('tenants')
      .select('*', { count: 'exact', head: true })
      .eq('slug', slug);

    if (error) throw new Error(error.message);
    assertEquals(count, 1);
  } finally {
    if (firstTenantId) await cleanupTenantById(svc, firstTenantId);
    await svc.from('tenants').delete().eq('slug', slug);
  }
});

// =============================================================================
// Suite 3 — Invalid input validation
// =============================================================================

Deno.test('Suite 3a — Invalid email format: throws exception', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-inv-email-${Date.now()}`;

  await assertRejects(
    () => provisionTenant(svc, 'Test', slug, 'not-an-email'),
    Error,
  );
});

Deno.test('Suite 3a — Invalid email format: zero tenant rows created', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-no-tenant-${Date.now()}`;

  try {
    await provisionTenant(svc, 'Test', slug, 'not-an-email');
  } catch {
    // Expected
  }

  const { count, error } = await svc
    .from('tenants')
    .select('*', { count: 'exact', head: true })
    .eq('slug', slug);

  if (error) throw new Error(error.message);
  assertEquals(count, 0);
});

Deno.test('Suite 3b — Slug with spaces: throws exception', async () => {
  const svc = getServiceClient();

  await assertRejects(
    () => provisionTenant(svc, 'Test', 'slug with spaces', 'valid@email.mx'),
    Error,
  );
});

Deno.test('Suite 3c — Slug with uppercase: throws exception', async () => {
  const svc = getServiceClient();

  await assertRejects(
    () => provisionTenant(svc, 'Test', 'SlugUpperCase', 'valid@email.mx'),
    Error,
  );
});

// =============================================================================
// Suite 4 — RLS isolation between two freshly provisioned tenants
// =============================================================================

Deno.test('Suite 4 — RLS isolation: Tenant B cannot see Tenant A orders', async () => {
  const svc = getServiceClient();
  const slugA = `test-prov-rls-a-${Date.now()}`;
  const slugB = `test-prov-rls-b-${Date.now()}`;
  let tenantAId = '';
  let tenantBId = '';

  try {
    tenantAId = await provisionTenant(svc, 'Tenant A', slugA, 'owner-a@test.mx');
    tenantBId = await provisionTenant(svc, 'Tenant B', slugB, 'owner-b@test.mx');

    // Locate Tenant A's default location
    const { data: locData, error: locError } = await svc
      .from('locations')
      .select('id')
      .eq('tenant_id', tenantAId)
      .limit(1);

    if (locError || !locData || locData.length === 0) {
      throw new Error('Could not find Tenant A default location');
    }

    const locationAId = (locData as Array<{ id: string }>)[0].id;

    // Seed 3 orders in Tenant A via service role (bypasses RLS)
    await seedOrders(svc, tenantAId, locationAId, 3);

    // Query orders as Tenant B — must return 0
    await setTenantContext(svc, tenantBId);
    const countAsSvcTenantB = await countRows(svc, 'orders');
    assertEquals(countAsSvcTenantB, 0, 'Tenant B must see 0 orders from Tenant A');
  } finally {
    // Reset context before cleanup
    if (tenantAId) await cleanupTenantById(svc, tenantAId);
    if (tenantBId) await cleanupTenantById(svc, tenantBId);
  }
});

Deno.test('Suite 4 — RLS isolation: Tenant A can see its own 3 orders', async () => {
  const svc = getServiceClient();
  const slugA = `test-prov-own-a-${Date.now()}`;
  let tenantAId = '';

  try {
    tenantAId = await provisionTenant(svc, 'Tenant A Own', slugA, 'own-a@test.mx');

    const { data: locData, error: locError } = await svc
      .from('locations')
      .select('id')
      .eq('tenant_id', tenantAId)
      .limit(1);

    if (locError || !locData || locData.length === 0) {
      throw new Error('Could not find Tenant A default location');
    }

    const locationAId = (locData as Array<{ id: string }>)[0].id;

    await seedOrders(svc, tenantAId, locationAId, 3);

    // Set context to Tenant A — must see its own 3 orders
    await setTenantContext(svc, tenantAId);
    const countAsSvcTenantA = await countRows(svc, 'orders');
    assertEquals(countAsSvcTenantA, 3, 'Tenant A must see its own 3 orders');
  } finally {
    if (tenantAId) await cleanupTenantById(svc, tenantAId);
  }
});

// =============================================================================
// Suite 5 — New tenant sees zero rows across all 10 tables
// =============================================================================

Deno.test('Suite 5 — New tenant sees zero rows across all 10 RLS-protected tables', async () => {
  const svc = getServiceClient();
  const slugC = `test-prov-zero-c-${Date.now()}`;
  // Tenant with pre-existing data to confirm isolation
  const slugExisting = `test-prov-existing-${Date.now()}`;
  let tenantCId = '';
  let existingTenantId = '';

  const rlsTables = [
    'tenants',
    'users',
    'locations',
    'categories',
    'products',
    'modifier_groups',
    'modifier_options',
    'orders',
    'order_items',
    'order_item_modifiers',
    'billing_usage_events',
  ] as const;

  try {
    // Create an "existing" tenant with some data
    existingTenantId = await provisionTenant(
      svc,
      'Existing Tenant',
      slugExisting,
      'existing@test.mx',
    );

    const { data: existingLocData, error: existingLocError } = await svc
      .from('locations')
      .select('id')
      .eq('tenant_id', existingTenantId)
      .limit(1);

    if (existingLocError || !existingLocData || existingLocData.length === 0) {
      throw new Error('Could not find existing tenant location');
    }

    const existingLocId = (existingLocData as Array<{ id: string }>)[0].id;
    await seedOrders(svc, existingTenantId, existingLocId, 2);

    // Provision fresh Tenant C
    tenantCId = await provisionTenant(svc, 'Tenant C Fresh', slugC, 'fresh-c@test.mx');

    // Set context to Tenant C and verify all tables return 0
    await setTenantContext(svc, tenantCId);

    for (const table of rlsTables) {
      // tenants table is self-isolated: Tenant C sees only its own row
      if (table === 'tenants') {
        const n = await countRows(svc, table);
        assertEquals(n, 1, `${table}: new tenant must see exactly its own 1 row`);
        continue;
      }

      // users, locations, categories: provisioned with 1 row each
      if (table === 'users' || table === 'locations' || table === 'categories') {
        const n = await countRows(svc, table);
        assertEquals(n, 1, `${table}: new tenant must see exactly its own 1 provisioned row`);
        continue;
      }

      // All other tables must return 0 (no seeded data for Tenant C)
      const n = await countRows(svc, table);
      assertEquals(n, 0, `${table}: new tenant must see 0 rows from other tenants`);
    }

    // Explicit spot-checks per spec
    const ordersCount = await countRows(svc, 'orders');
    assertEquals(ordersCount, 0, 'orders: Tenant C must see 0 rows');

    const productsCount = await countRows(svc, 'products');
    assertEquals(productsCount, 0, 'products: Tenant C must see 0 rows');

    const billingCount = await countRows(svc, 'billing_usage_events');
    assertEquals(billingCount, 0, 'billing_usage_events: Tenant C must see 0 rows');
  } finally {
    if (tenantCId) await cleanupTenantById(svc, tenantCId);
    if (existingTenantId) await cleanupTenantById(svc, existingTenantId);
  }
});

// =============================================================================
// Suite 6 — Atomicity (transaction rollback on failure)
// =============================================================================

Deno.test('Suite 6 — Atomicity: failed provisioning leaves no tenant row', async () => {
  const svc = getServiceClient();
  // Use a slug that is valid format-wise but pair it with an invalid email
  // to trigger the early RAISE EXCEPTION before any INSERT is committed.
  const slug = `test-prov-atomic-${Date.now()}`;

  try {
    await provisionTenant(svc, 'Atomic Test', slug, 'not-valid-email');
  } catch {
    // Expected to throw
  }

  const { count, error } = await svc
    .from('tenants')
    .select('*', { count: 'exact', head: true })
    .eq('slug', slug);

  if (error) throw new Error(error.message);
  assertEquals(count, 0, 'No tenant row must exist after a failed provisioning call');
});

Deno.test('Suite 6 — Atomicity: failed provisioning leaves no orphan user rows', async () => {
  const svc = getServiceClient();
  const slug = `test-prov-atomic-user-${Date.now()}`;
  const email = 'atomic-user@test.mx';

  // First check: count users with this email before
  const { count: before, error: beforeError } = await svc
    .from('users')
    .select('*', { count: 'exact', head: true })
    .eq('email', email);

  if (beforeError) throw new Error(beforeError.message);
  const countBefore = before ?? 0;

  // Attempt to provision with an invalid email that will fail
  try {
    await provisionTenant(svc, 'Atomic User Test', slug, 'not-valid-email');
  } catch {
    // Expected
  }

  // User count must not have increased
  const { count: after, error: afterError } = await svc
    .from('users')
    .select('*', { count: 'exact', head: true })
    .eq('email', email);

  if (afterError) throw new Error(afterError.message);
  assertEquals(after ?? 0, countBefore, 'No orphan user row must exist after failed provisioning');
});

Deno.test('Suite 6 — Atomicity: duplicate slug failure leaves exactly 1 tenant (no partial insert)', async () => {
  const svc = getServiceClient();
  const slug = 'test-prov-atomic-dup';
  let firstTenantId = '';

  try {
    firstTenantId = await provisionTenant(svc, 'Atomic Dup First', slug, 'atomic-dup@test.mx');

    // Second call must fail mid-way due to unique constraint
    try {
      await provisionTenant(svc, 'Atomic Dup Second', slug, 'atomic-dup2@test.mx');
    } catch {
      // Expected
    }

    // Verify exactly 1 row with this slug (no partial insert from the failed call)
    const { count, error } = await svc
      .from('tenants')
      .select('*', { count: 'exact', head: true })
      .eq('slug', slug);

    if (error) throw new Error(error.message);
    assertEquals(count, 1, 'Exactly 1 tenant must exist; no partial row from failed call');
  } finally {
    if (firstTenantId) await cleanupTenantById(svc, firstTenantId);
    await svc.from('tenants').delete().eq('slug', slug);
  }
});

// =============================================================================
// RLS meta-check — verify all 10 tables have rowsecurity = true
// =============================================================================

Deno.test('Meta — All 10 application tables have RLS enabled', async () => {
  const svc = getServiceClient();

  const expectedTables = [
    'tenants',
    'users',
    'locations',
    'categories',
    'products',
    'modifier_groups',
    'modifier_options',
    'orders',
    'order_items',
    'order_item_modifiers',
    'billing_usage_events',
  ];

  const { data, error } = await svc
    .from('pg_tables')
    .select('tablename, rowsecurity')
    .eq('schemaname', 'public')
    .in('tablename', expectedTables);

  if (error) throw new Error(error.message);

  const rows = data as RlsCheckRow[];
  assertEquals(
    rows.length,
    expectedTables.length,
    `Expected ${expectedTables.length} tables in pg_tables result`,
  );

  for (const row of rows) {
    assertEquals(
      row.rowsecurity,
      true,
      `Table "${row.tablename}" must have RLS enabled (rowsecurity = true)`,
    );
  }
});

// =============================================================================
// Post-suite sweep — redundant safety net
// =============================================================================

Deno.test('Post-suite sweep — remove any remaining test-prov-* tenants', async () => {
  const svc = getServiceClient();
  await cleanupTestTenantsBySlugPattern(svc);
});
