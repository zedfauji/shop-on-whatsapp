-- =============================================================================
-- Project Tapatío Cloud — Initial Database Schema
-- Migration: 001_initial_schema.sql
-- Multi-Tenancy Model: Shared Database, Shared Schema
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- =============================================================================
-- ENUMS
-- =============================================================================

CREATE TYPE user_role AS ENUM ('owner', 'manager', 'staff');
CREATE TYPE plan_tier AS ENUM ('starter', 'growth', 'professional', 'enterprise');
CREATE TYPE modifier_type AS ENUM ('single', 'multi');
CREATE TYPE order_status AS ENUM ('pending', 'confirmed', 'preparing', 'ready', 'delivered', 'cancelled');
CREATE TYPE payment_method AS ENUM ('card', 'spei', 'oxxo', 'cash', 'bank_transfer');
CREATE TYPE payment_status AS ENUM ('pending', 'pending_verification', 'approved', 'rejected', 'cancelled', 'expired');
CREATE TYPE billing_event_type AS ENUM ('whatsapp_sent', 'order_processed', 'storage_gb');

-- =============================================================================
-- TABLE: tenants
-- =============================================================================

CREATE TABLE tenants (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug           TEXT NOT NULL UNIQUE,              -- URL subdomain: "burgers-mx"
  name           TEXT NOT NULL,
  plan_tier      plan_tier NOT NULL DEFAULT 'starter',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settings       JSONB NOT NULL DEFAULT '{}'::jsonb, -- branding, hours, delivery config
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,

  CONSTRAINT tenants_slug_format CHECK (slug ~ '^[a-z0-9-]{3,63}$')
);

CREATE INDEX idx_tenants_slug ON tenants(slug);

-- =============================================================================
-- TABLE: users
-- =============================================================================

CREATE TABLE users (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email          TEXT NOT NULL,
  role           user_role NOT NULL DEFAULT 'staff',
  auth_user_id   UUID,                              -- Supabase Auth user ID
  full_name      TEXT,
  phone          TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT users_email_tenant_unique UNIQUE (tenant_id, email)
);

CREATE INDEX idx_users_tenant_id ON users(tenant_id);
CREATE INDEX idx_users_auth_user_id ON users(auth_user_id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "users_tenant_isolation" ON users
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: locations
-- =============================================================================

CREATE TABLE locations (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,                     -- e.g., "Sucursal Centro"
  address        TEXT,
  timezone       TEXT NOT NULL DEFAULT 'America/Mexico_City',
  phone          TEXT,                              -- Voice phone for this location
  whatsapp_number TEXT,                             -- WhatsApp number for this location (+521XXXXXXXXXX)
  wasender_session_id TEXT,                         -- Wasender session ID for this location
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  settings       JSONB NOT NULL DEFAULT '{}'::jsonb  -- hours, delivery_zones, min_order, etc.
);

CREATE INDEX idx_locations_tenant_id ON locations(tenant_id);

ALTER TABLE locations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "locations_tenant_isolation" ON locations
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: categories
-- =============================================================================

CREATE TABLE categories (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  location_id    UUID REFERENCES locations(id) ON DELETE SET NULL, -- NULL = all locations
  parent_id      UUID REFERENCES categories(id) ON DELETE CASCADE, -- Self-ref: NULL = top-level
  name           TEXT NOT NULL,
  description    TEXT,
  image_url      TEXT,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT categories_depth_check CHECK (
    -- Enforced at application level: max 3 levels of nesting
    parent_id IS NULL OR parent_id != id
  )
);

CREATE INDEX idx_categories_tenant_id ON categories(tenant_id);
CREATE INDEX idx_categories_parent_id ON categories(parent_id);
CREATE INDEX idx_categories_sort_order ON categories(tenant_id, sort_order);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "categories_tenant_isolation" ON categories
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: products
-- =============================================================================

CREATE TABLE products (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_id    UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name           TEXT NOT NULL,
  description    TEXT,
  base_price     NUMERIC(10, 2) NOT NULL CHECK (base_price >= 0),  -- MXN
  original_price NUMERIC(10, 2) CHECK (original_price >= 0),       -- MXN, for discount display
  image_url      TEXT,
  images         TEXT[] NOT NULL DEFAULT '{}',                     -- Additional images
  sku            TEXT,
  stock_qty      INTEGER,                           -- NULL = unlimited / not tracked
  tags           TEXT[] NOT NULL DEFAULT '{}',
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT products_sku_tenant_unique UNIQUE (tenant_id, sku)
);

CREATE INDEX idx_products_tenant_id ON products(tenant_id);
CREATE INDEX idx_products_category_id ON products(category_id);
CREATE INDEX idx_products_is_active ON products(tenant_id, is_active);
CREATE INDEX idx_products_name_trgm ON products USING gin(name gin_trgm_ops);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "products_tenant_isolation" ON products
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: modifier_groups
-- =============================================================================

CREATE TABLE modifier_groups (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id     UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,                     -- e.g., "Tamaño", "Extras"
  type           modifier_type NOT NULL DEFAULT 'single',
  is_required    BOOLEAN NOT NULL DEFAULT FALSE,
  min_selections INTEGER NOT NULL DEFAULT 0,
  max_selections INTEGER NOT NULL DEFAULT 1,        -- 0 = unlimited (for multi)
  sort_order     INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT modifier_groups_selections_valid CHECK (
    (type = 'single' AND max_selections = 1) OR
    (type = 'multi' AND max_selections >= 0 AND min_selections >= 0)
  )
);

CREATE INDEX idx_modifier_groups_tenant_id ON modifier_groups(tenant_id);
CREATE INDEX idx_modifier_groups_product_id ON modifier_groups(product_id);

ALTER TABLE modifier_groups ENABLE ROW LEVEL SECURITY;

CREATE POLICY "modifier_groups_tenant_isolation" ON modifier_groups
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: modifier_options
-- =============================================================================

CREATE TABLE modifier_options (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id          UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  modifier_group_id  UUID NOT NULL REFERENCES modifier_groups(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,                 -- e.g., "Grande", "Jalapeños extra"
  price_delta        NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (price_delta >= 0), -- MXN
  is_default         BOOLEAN NOT NULL DEFAULT FALSE,
  is_active          BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order         INTEGER NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_modifier_options_tenant_id ON modifier_options(tenant_id);
CREATE INDEX idx_modifier_options_group_id ON modifier_options(modifier_group_id);

ALTER TABLE modifier_options ENABLE ROW LEVEL SECURITY;

CREATE POLICY "modifier_options_tenant_isolation" ON modifier_options
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: orders
-- =============================================================================

CREATE TABLE orders (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id             UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  location_id           UUID NOT NULL REFERENCES locations(id) ON DELETE RESTRICT,
  order_number          SERIAL,                          -- Human-readable sequential number per tenant
  status                order_status NOT NULL DEFAULT 'pending',
  customer_name         TEXT NOT NULL,
  customer_phone        TEXT NOT NULL,                   -- +521XXXXXXXXXX format
  customer_email        TEXT,
  delivery_address      TEXT,
  notes                 TEXT,
  subtotal_mxn          NUMERIC(10, 2) NOT NULL CHECK (subtotal_mxn >= 0),
  delivery_fee_mxn      NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (delivery_fee_mxn >= 0),
  total_mxn             NUMERIC(10, 2) NOT NULL CHECK (total_mxn >= 0),
  payment_method        payment_method NOT NULL,
  payment_status        payment_status NOT NULL DEFAULT 'pending',
  payment_reference     TEXT,                            -- CLABE / OXXO ref / MP payment_id
  payment_proof_url     TEXT,                            -- Customer-uploaded transfer proof
  payment_approved_at   TIMESTAMPTZ,
  whatsapp_sent_at      TIMESTAMPTZ,                     -- When kitchen notification was sent
  cancellation_reason   TEXT,
  metadata              JSONB NOT NULL DEFAULT '{}'::jsonb, -- MP response data, etc.
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_orders_tenant_id ON orders(tenant_id);
CREATE INDEX idx_orders_location_id ON orders(location_id);
CREATE INDEX idx_orders_status ON orders(tenant_id, status);
CREATE INDEX idx_orders_payment_status ON orders(tenant_id, payment_status);
CREATE INDEX idx_orders_created_at ON orders(tenant_id, created_at DESC);
CREATE INDEX idx_orders_customer_phone ON orders(tenant_id, customer_phone);
CREATE INDEX idx_orders_payment_reference ON orders(tenant_id, payment_reference) WHERE payment_reference IS NOT NULL;

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "orders_tenant_isolation" ON orders
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: order_items
-- =============================================================================

CREATE TABLE order_items (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id       UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id      UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name    TEXT NOT NULL,                  -- Snapshot at time of order
  quantity        INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_mxn  NUMERIC(10, 2) NOT NULL CHECK (unit_price_mxn >= 0),
  total_price_mxn NUMERIC(10, 2) NOT NULL CHECK (total_price_mxn >= 0),
  notes           TEXT,                           -- Special instructions for this item
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_items_tenant_id ON order_items(tenant_id);
CREATE INDEX idx_order_items_order_id ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_items_tenant_isolation" ON order_items
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: order_item_modifiers
-- =============================================================================

CREATE TABLE order_item_modifiers (
  id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id           UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  order_item_id       UUID NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
  modifier_option_id  UUID NOT NULL REFERENCES modifier_options(id) ON DELETE RESTRICT,
  modifier_name       TEXT NOT NULL,              -- Snapshot: group name + option name
  option_name         TEXT NOT NULL,              -- Snapshot at time of order
  price_delta_mxn     NUMERIC(10, 2) NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_order_item_modifiers_tenant_id ON order_item_modifiers(tenant_id);
CREATE INDEX idx_order_item_modifiers_order_item_id ON order_item_modifiers(order_item_id);

ALTER TABLE order_item_modifiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "order_item_modifiers_tenant_isolation" ON order_item_modifiers
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- TABLE: billing_usage_events
-- =============================================================================

CREATE TABLE billing_usage_events (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id   UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type  billing_event_type NOT NULL,
  quantity    NUMERIC(12, 4) NOT NULL DEFAULT 1,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,  -- order_id, message_id, etc.
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_billing_events_tenant_id ON billing_usage_events(tenant_id);
CREATE INDEX idx_billing_events_type ON billing_usage_events(tenant_id, event_type);
CREATE INDEX idx_billing_events_created_at ON billing_usage_events(tenant_id, created_at DESC);

ALTER TABLE billing_usage_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "billing_usage_events_tenant_isolation" ON billing_usage_events
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- VIEW: tenant_monthly_usage
-- =============================================================================

CREATE VIEW tenant_monthly_usage AS
SELECT
  tenant_id,
  DATE_TRUNC('month', created_at) AS billing_month,
  SUM(CASE WHEN event_type = 'whatsapp_sent'   THEN quantity ELSE 0 END) AS whatsapp_messages,
  SUM(CASE WHEN event_type = 'order_processed' THEN quantity ELSE 0 END) AS orders_processed,
  SUM(CASE WHEN event_type = 'storage_gb'      THEN quantity ELSE 0 END) AS storage_gb_used
FROM billing_usage_events
GROUP BY tenant_id, billing_month;

-- =============================================================================
-- FUNCTION: update_updated_at()
-- Trigger function to auto-update updated_at on all tables
-- =============================================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Apply updated_at triggers to all relevant tables
CREATE TRIGGER trg_tenants_updated_at     BEFORE UPDATE ON tenants     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_users_updated_at       BEFORE UPDATE ON users       FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_locations_updated_at   BEFORE UPDATE ON locations   FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_categories_updated_at  BEFORE UPDATE ON categories  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_products_updated_at    BEFORE UPDATE ON products    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_modifier_groups_updated_at BEFORE UPDATE ON modifier_groups FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_modifier_options_updated_at BEFORE UPDATE ON modifier_options FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_orders_updated_at      BEFORE UPDATE ON orders      FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- =============================================================================
-- FUNCTION: provision_new_tenant(p_name, p_slug, p_owner_email)
-- Creates a complete new tenant with default data in a single transaction
-- =============================================================================

CREATE OR REPLACE FUNCTION provision_new_tenant(
  p_name          TEXT,
  p_slug          TEXT,
  p_owner_email   TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_tenant_id   UUID;
  v_location_id UUID;
  v_category_id UUID;
BEGIN
  -- Validate inputs
  IF p_name IS NULL OR LENGTH(TRIM(p_name)) = 0 THEN
    RAISE EXCEPTION 'Tenant name cannot be empty';
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9-]{3,63}$' THEN
    RAISE EXCEPTION 'Tenant slug must be 3–63 lowercase alphanumeric characters or hyphens';
  END IF;
  IF p_owner_email IS NULL OR p_owner_email !~ '^[^@]+@[^@]+\.[^@]+$' THEN
    RAISE EXCEPTION 'Invalid owner email format';
  END IF;

  -- 1. Insert tenant
  INSERT INTO tenants (name, slug, plan_tier)
  VALUES (p_name, p_slug, 'starter')
  RETURNING id INTO v_tenant_id;

  -- 2. Create owner user record
  INSERT INTO users (tenant_id, email, role, full_name)
  VALUES (v_tenant_id, p_owner_email, 'owner', p_name || ' Admin');

  -- 3. Create default location
  INSERT INTO locations (tenant_id, name, timezone, is_active)
  VALUES (v_tenant_id, p_name, 'America/Mexico_City', TRUE)
  RETURNING id INTO v_location_id;

  -- 4. Create starter category "Menú Principal"
  INSERT INTO categories (tenant_id, location_id, name, sort_order, is_active)
  VALUES (v_tenant_id, v_location_id, 'Menú Principal', 0, TRUE)
  RETURNING id INTO v_category_id;

  -- Return new tenant ID
  RETURN v_tenant_id;

EXCEPTION
  WHEN OTHERS THEN
    -- Transaction automatically rolled back by Postgres on exception
    RAISE EXCEPTION 'provision_new_tenant failed: % (SQLSTATE: %)', SQLERRM, SQLSTATE;
END;
$$;

-- Grant execute to authenticated role (Supabase)
GRANT EXECUTE ON FUNCTION provision_new_tenant(TEXT, TEXT, TEXT) TO authenticated;

-- =============================================================================
-- FUNCTION: set_tenant_context(p_tenant_id UUID)
-- Sets the RLS session variable for the current request.
-- Call at the start of every Edge Function request to scope all queries.
-- =============================================================================

CREATE OR REPLACE FUNCTION set_tenant_context(p_tenant_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  PERFORM set_config('app.current_tenant', p_tenant_id::text, true);
END;
$$;

-- Grant execute to authenticated and anon roles
GRANT EXECUTE ON FUNCTION set_tenant_context(UUID) TO authenticated, anon;

COMMENT ON FUNCTION set_tenant_context IS 'Sets app.current_tenant session variable for RLS policy evaluation. Must be called before any tenant-scoped query.';

-- =============================================================================
-- RLS: tenants table
-- (Users can only see their own tenant row via auth.uid lookup)
-- =============================================================================

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tenants_self_isolation" ON tenants
  USING (id = current_setting('app.current_tenant')::uuid);

-- =============================================================================
-- COMMENTS for documentation
-- =============================================================================

COMMENT ON TABLE tenants IS 'Top-level multi-tenant entity. One row per business account.';
COMMENT ON TABLE users IS 'Staff/admin users scoped to a single tenant.';
COMMENT ON TABLE locations IS 'Physical branches or virtual storefronts under a tenant.';
COMMENT ON TABLE categories IS 'Hierarchical product categories (max 3 levels via parent_id).';
COMMENT ON TABLE products IS 'Menu items with pricing, inventory, and images.';
COMMENT ON TABLE modifier_groups IS 'Option groups for products (e.g., Size, Extras). Single or multi-select.';
COMMENT ON TABLE modifier_options IS 'Individual choices within a modifier group with optional price adder.';
COMMENT ON TABLE orders IS 'Customer orders with payment status and WhatsApp delivery tracking.';
COMMENT ON TABLE order_items IS 'Line items per order. Snapshots product name/price at order time.';
COMMENT ON TABLE order_item_modifiers IS 'Selected modifier options per order item. Snapshots names at order time.';
COMMENT ON TABLE billing_usage_events IS 'Append-only log of metered events for usage-based billing.';
COMMENT ON VIEW tenant_monthly_usage IS 'Aggregated monthly usage metrics per tenant for billing.';
COMMENT ON FUNCTION provision_new_tenant IS 'Creates a new tenant with owner user, default location, and starter category in a single atomic transaction.';
