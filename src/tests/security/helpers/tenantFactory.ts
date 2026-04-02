/**
 * Tenant factory helpers for RLS security audit tests.
 *
 * All operations use the Supabase service role key, which bypasses RLS.
 * This is intentional: setup and teardown must be able to insert and delete
 * data across tenant boundaries — only the attack clients are restricted.
 *
 * Test runner: Deno (run with `deno test`)
 */

import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Service-role client (bypasses RLS — test setup / teardown only)
// ---------------------------------------------------------------------------

function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!url || !key) {
    throw new Error(
      'Missing required env vars: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set',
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

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

/**
 * A fully provisioned test tenant with all fixture data and a cleanup handle.
 */
export interface TestTenant {
  /** UUID of the tenant row in `tenants` */
  tenantId: string;
  /** UUID of the owner user row in `users` */
  userId: string;
  /** UUID of the default location row in `locations` */
  locationId: string;
  /** URL-safe slug used during provisioning */
  slug: string;
  /** Call this after the test to remove all rows created by this tenant */
  cleanup: () => Promise<void>;
}

// ---------------------------------------------------------------------------
// createTestTenant
// ---------------------------------------------------------------------------

/**
 * Provisions a new test tenant via `provision_new_tenant` RPC (which runs as
 * SECURITY DEFINER and bypasses RLS), then looks up the created user and
 * location rows. Returns a `TestTenant` with a cleanup function.
 *
 * @param suffix - Short label appended to slugs to avoid collisions
 */
export async function createTestTenant(suffix: string): Promise<TestTenant> {
  const svc = getServiceClient();

  const slug = `test-rls-${suffix}-${Date.now()}`;
  const name = `RLS Test Tenant ${suffix}`;
  const ownerEmail = `rls-owner-${suffix}-${Date.now()}@test.internal`;

  // Provision via the same RPC that production uses — validates slug format etc.
  const { data: tenantId, error: provisionError } = await svc.rpc('provision_new_tenant', {
    p_name: name,
    p_slug: slug,
    p_owner_email: ownerEmail,
  });

  if (provisionError || typeof tenantId !== 'string') {
    throw new Error(
      `provision_new_tenant failed for suffix="${suffix}": ${provisionError?.message ?? 'null return'}`,
    );
  }

  // Fetch the owner user row
  const { data: usersData, error: userError } = await svc
    .from('users')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('role', 'owner')
    .limit(1);

  if (userError || !usersData || usersData.length === 0) {
    throw new Error(
      `Could not find owner user for tenant ${tenantId}: ${userError?.message ?? 'empty result'}`,
    );
  }

  const userId = (usersData[0] as { id: string }).id;

  // Fetch the default location row
  const { data: locationsData, error: locationError } = await svc
    .from('locations')
    .select('id')
    .eq('tenant_id', tenantId)
    .limit(1);

  if (locationError || !locationsData || locationsData.length === 0) {
    throw new Error(
      `Could not find default location for tenant ${tenantId}: ${locationError?.message ?? 'empty result'}`,
    );
  }

  const locationId = (locationsData[0] as { id: string }).id;

  // Build cleanup — delete the tenant row; CASCADE takes care of children.
  const cleanup = async (): Promise<void> => {
    const { error: cleanupError } = await svc
      .from('tenants')
      .delete()
      .eq('id', tenantId);

    if (cleanupError) {
      // Log but do not throw: cleanup failures should not mask test results.
      console.error(`[tenantFactory] cleanup failed for tenant ${tenantId}:`, cleanupError.message);
    }
  };

  return { tenantId, userId, locationId, slug, cleanup };
}

// ---------------------------------------------------------------------------
// seedTenantData
// ---------------------------------------------------------------------------

/**
 * Inserts representative data for a tenant so that cross-tenant SELECT,
 * UPDATE, and DELETE tests have real rows to target.
 *
 * Creates:
 *   - 3 categories
 *   - 3 products (one per category)
 *   - 2 orders
 *   - 5 order_items (distributed across the two orders)
 *   - 2 billing_usage_events
 *
 * @param tenantId  - UUID of the tenant to seed
 * @param locationId - UUID of the location to attach orders to
 */
export async function seedTenantData(tenantId: string, locationId: string): Promise<void> {
  const svc = getServiceClient();

  // -------------------------------------------------------------------------
  // 1. Insert 3 categories
  // -------------------------------------------------------------------------
  const categoryRows = [
    { tenant_id: tenantId, name: 'Burgers', sort_order: 0, is_active: true },
    { tenant_id: tenantId, name: 'Drinks', sort_order: 1, is_active: true },
    { tenant_id: tenantId, name: 'Desserts', sort_order: 2, is_active: true },
  ];

  const { data: categories, error: catError } = await svc
    .from('categories')
    .insert(categoryRows)
    .select('id');

  if (catError || !categories || categories.length !== 3) {
    throw new Error(`seedTenantData: category insert failed: ${catError?.message ?? 'bad count'}`);
  }

  const [cat1, cat2, cat3] = categories as Array<{ id: string }>;

  // -------------------------------------------------------------------------
  // 2. Insert 3 products
  // -------------------------------------------------------------------------
  const productRows = [
    {
      tenant_id: tenantId,
      category_id: cat1.id,
      name: 'Classic Burger',
      base_price: 120.0,
      is_active: true,
      sort_order: 0,
    },
    {
      tenant_id: tenantId,
      category_id: cat2.id,
      name: 'Agua de Jamaica',
      base_price: 35.0,
      is_active: true,
      sort_order: 0,
    },
    {
      tenant_id: tenantId,
      category_id: cat3.id,
      name: 'Churros',
      base_price: 55.0,
      is_active: true,
      sort_order: 0,
    },
  ];

  const { data: products, error: prodError } = await svc
    .from('products')
    .insert(productRows)
    .select('id');

  if (prodError || !products || products.length !== 3) {
    throw new Error(`seedTenantData: product insert failed: ${prodError?.message ?? 'bad count'}`);
  }

  const [prod1, prod2, prod3] = products as Array<{ id: string }>;

  // -------------------------------------------------------------------------
  // 3. Insert 2 orders
  // -------------------------------------------------------------------------
  const orderRows = [
    {
      tenant_id: tenantId,
      location_id: locationId,
      status: 'pending',
      customer_name: 'Test Customer A',
      customer_phone: '+5215500000001',
      subtotal_mxn: 155.0,
      delivery_fee_mxn: 0,
      total_mxn: 155.0,
      payment_method: 'cash',
      payment_status: 'pending',
    },
    {
      tenant_id: tenantId,
      location_id: locationId,
      status: 'confirmed',
      customer_name: 'Test Customer B',
      customer_phone: '+5215500000002',
      subtotal_mxn: 175.0,
      delivery_fee_mxn: 20,
      total_mxn: 195.0,
      payment_method: 'card',
      payment_status: 'approved',
    },
  ];

  const { data: orders, error: orderError } = await svc
    .from('orders')
    .insert(orderRows)
    .select('id');

  if (orderError || !orders || orders.length !== 2) {
    throw new Error(`seedTenantData: order insert failed: ${orderError?.message ?? 'bad count'}`);
  }

  const [order1, order2] = orders as Array<{ id: string }>;

  // -------------------------------------------------------------------------
  // 4. Insert 5 order_items
  // -------------------------------------------------------------------------
  const itemRows = [
    {
      tenant_id: tenantId,
      order_id: order1.id,
      product_id: prod1.id,
      product_name: 'Classic Burger',
      quantity: 1,
      unit_price_mxn: 120.0,
      total_price_mxn: 120.0,
    },
    {
      tenant_id: tenantId,
      order_id: order1.id,
      product_id: prod2.id,
      product_name: 'Agua de Jamaica',
      quantity: 1,
      unit_price_mxn: 35.0,
      total_price_mxn: 35.0,
    },
    {
      tenant_id: tenantId,
      order_id: order2.id,
      product_id: prod1.id,
      product_name: 'Classic Burger',
      quantity: 2,
      unit_price_mxn: 120.0,
      total_price_mxn: 240.0,
    },
    {
      tenant_id: tenantId,
      order_id: order2.id,
      product_id: prod3.id,
      product_name: 'Churros',
      quantity: 1,
      unit_price_mxn: 55.0,
      total_price_mxn: 55.0,
    },
    {
      tenant_id: tenantId,
      order_id: order2.id,
      product_id: prod2.id,
      product_name: 'Agua de Jamaica',
      quantity: 1,
      unit_price_mxn: 35.0,
      total_price_mxn: 35.0,
    },
  ];

  const { error: itemError } = await svc.from('order_items').insert(itemRows);

  if (itemError) {
    throw new Error(`seedTenantData: order_items insert failed: ${itemError.message}`);
  }

  // -------------------------------------------------------------------------
  // 5. Insert 2 billing_usage_events
  // -------------------------------------------------------------------------
  const billingRows = [
    {
      tenant_id: tenantId,
      event_type: 'order_processed',
      quantity: 1,
      metadata: { order_id: order1.id },
    },
    {
      tenant_id: tenantId,
      event_type: 'whatsapp_sent',
      quantity: 1,
      metadata: { order_id: order2.id },
    },
  ];

  const { error: billingError } = await svc.from('billing_usage_events').insert(billingRows);

  if (billingError) {
    throw new Error(`seedTenantData: billing_usage_events insert failed: ${billingError.message}`);
  }
}
