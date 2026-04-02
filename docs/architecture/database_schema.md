# Database Schema — Project Tapatío Cloud
*Multi-Tenancy Model: Shared Database, Shared Schema*

---

## Tenancy Isolation Architecture

Every table in the system includes `tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE`. Row Level Security (RLS) is enabled on all tables. The current tenant context is injected per-request via:

```sql
SET LOCAL app.current_tenant = '[uuid]';
```

This value is sourced from the verified Supabase JWT claim `tenant_id`, injected by the Edge Function middleware before any database operation.

**RLS Policy Template (applied to ALL tables):**
```sql
CREATE POLICY "[table]_tenant_isolation" ON [table]
  USING (tenant_id = current_setting('app.current_tenant')::uuid);
```

---

## Entity Relationship Diagram

```mermaid
erDiagram
    tenants ||--o{ users : "has"
    tenants ||--o{ locations : "has"
    tenants ||--o{ categories : "has"
    tenants ||--o{ products : "has"
    tenants ||--o{ modifier_groups : "has"
    tenants ||--o{ modifier_options : "has"
    tenants ||--o{ orders : "has"
    tenants ||--o{ order_items : "has"
    tenants ||--o{ order_item_modifiers : "has"
    tenants ||--o{ billing_usage_events : "has"

    locations ||--o{ orders : "fulfills"
    locations ||--o{ categories : "scopes"

    categories ||--o{ categories : "parent_id (self-ref)"
    categories ||--o{ products : "contains"

    products ||--o{ modifier_groups : "has"
    modifier_groups ||--o{ modifier_options : "has"

    orders ||--o{ order_items : "contains"
    order_items ||--o{ order_item_modifiers : "has"

    order_items }|--|| products : "snapshots"
    order_item_modifiers }|--|| modifier_options : "snapshots"
```

---

## Table Specifications

### `tenants`
Root entity for the multi-tenant system.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK, DEFAULT uuid_generate_v4() | Tenant identifier |
| `slug` | TEXT | UNIQUE, NOT NULL, regex `^[a-z0-9-]{3,63}$` | URL subdomain (e.g., `burgers-mx`) |
| `name` | TEXT | NOT NULL | Display name |
| `plan_tier` | ENUM | NOT NULL, DEFAULT 'starter' | `starter\|growth\|professional\|enterprise` |
| `created_at` | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Creation timestamp |
| `updated_at` | TIMESTAMPTZ | NOT NULL, DEFAULT NOW() | Auto-updated via trigger |
| `settings` | JSONB | NOT NULL, DEFAULT '{}' | Branding, hours, delivery config |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | Soft-disable tenant |

**Indexes:** `idx_tenants_slug` (slug)

---

### `users`
Staff and admin users. Each user belongs to exactly one tenant.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | Tenant ownership |
| `email` | TEXT | NOT NULL, UNIQUE(tenant_id, email) | Login email |
| `role` | ENUM | NOT NULL, DEFAULT 'staff' | `owner\|manager\|staff` |
| `auth_user_id` | UUID | | Supabase Auth UID |
| `full_name` | TEXT | | Display name |
| `phone` | TEXT | | Staff phone |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | Account enabled |
| `created_at` | TIMESTAMPTZ | NOT NULL | |
| `updated_at` | TIMESTAMPTZ | NOT NULL | Auto-updated |

**Indexes:** `idx_users_tenant_id`, `idx_users_auth_user_id`

---

### `locations`
Physical or virtual storefronts under a tenant.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | |
| `name` | TEXT | NOT NULL | Branch name (e.g., "Sucursal Centro") |
| `address` | TEXT | | Street address |
| `timezone` | TEXT | NOT NULL, DEFAULT 'America/Mexico_City' | IANA timezone |
| `phone` | TEXT | | WhatsApp number (+521XXXXXXXXXX) |
| `wasender_session_id` | TEXT | | Wasender session for this location |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | |
| `settings` | JSONB | NOT NULL, DEFAULT '{}' | Hours, delivery_zones, min_order |

---

### `categories`
Hierarchical menu categories (max 3 levels via self-referencing `parent_id`).

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | |
| `location_id` | UUID | FK→locations, SET NULL | NULL = all locations |
| `parent_id` | UUID | FK→categories(id), CASCADE | NULL = top-level category |
| `name` | TEXT | NOT NULL | e.g., "Hamburguesas", "Smash" |
| `sort_order` | INTEGER | NOT NULL, DEFAULT 0 | Display order |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | |

**Indexes:** `idx_categories_tenant_id`, `idx_categories_parent_id`, `idx_categories_sort_order`

---

### `products`
Menu items with pricing and inventory.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | |
| `category_id` | UUID | NOT NULL, FK→categories, RESTRICT | |
| `name` | TEXT | NOT NULL | Product name |
| `description` | TEXT | | |
| `base_price` | NUMERIC(10,2) | NOT NULL, ≥ 0 | MXN base price |
| `original_price` | NUMERIC(10,2) | ≥ 0 | MXN price before discount |
| `image_url` | TEXT | | Primary image |
| `images` | TEXT[] | NOT NULL, DEFAULT '{}' | Additional images |
| `sku` | TEXT | UNIQUE(tenant_id, sku) | Stock keeping unit |
| `stock_qty` | INTEGER | | NULL = unlimited |
| `tags` | TEXT[] | NOT NULL, DEFAULT '{}' | Classification tags |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | Availability toggle |
| `sort_order` | INTEGER | NOT NULL, DEFAULT 0 | |

**Indexes:** `idx_products_tenant_id`, `idx_products_category_id`, `idx_products_is_active`, `idx_products_name_trgm` (GIN trigram for search)

---

### `modifier_groups`
Option groups attached to products (e.g., "Tamaño", "Extras").

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | |
| `product_id` | UUID | NOT NULL, FK→products, CASCADE | |
| `name` | TEXT | NOT NULL | Group label |
| `type` | ENUM | NOT NULL | `single\|multi` |
| `is_required` | BOOLEAN | NOT NULL, DEFAULT FALSE | Must select before adding to cart |
| `min_selections` | INTEGER | NOT NULL, DEFAULT 0 | Min choices (multi only) |
| `max_selections` | INTEGER | NOT NULL, DEFAULT 1 | Max choices; 0=unlimited |
| `sort_order` | INTEGER | NOT NULL, DEFAULT 0 | |

**Constraint:** `single` type forces `max_selections = 1`.

---

### `modifier_options`
Individual choices within a modifier group.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | UUID | PK | |
| `tenant_id` | UUID | NOT NULL, FK→tenants, CASCADE | |
| `modifier_group_id` | UUID | NOT NULL, FK→modifier_groups, CASCADE | |
| `name` | TEXT | NOT NULL | e.g., "Grande", "Jalapeños" |
| `price_delta` | NUMERIC(10,2) | NOT NULL, DEFAULT 0, ≥ 0 | Additional cost in MXN |
| `is_default` | BOOLEAN | NOT NULL, DEFAULT FALSE | Pre-selected in UI |
| `is_active` | BOOLEAN | NOT NULL, DEFAULT TRUE | |
| `sort_order` | INTEGER | NOT NULL, DEFAULT 0 | |

---

### `orders`
Customer orders. Complete audit trail with payment and WhatsApp state.

| Column | Type | Description |
|--------|------|-------------|
| `id` | UUID | PK |
| `tenant_id` | UUID | FK→tenants |
| `location_id` | UUID | FK→locations |
| `order_number` | SERIAL | Human-readable sequential number |
| `status` | ENUM | `pending\|confirmed\|preparing\|ready\|delivered\|cancelled` |
| `customer_name` | TEXT | |
| `customer_phone` | TEXT | +521XXXXXXXXXX format |
| `customer_email` | TEXT | Optional |
| `delivery_address` | TEXT | Optional |
| `notes` | TEXT | Order-level special instructions |
| `subtotal_mxn` | NUMERIC(10,2) | Pre-delivery-fee total |
| `delivery_fee_mxn` | NUMERIC(10,2) | DEFAULT 0 |
| `total_mxn` | NUMERIC(10,2) | Final charged amount |
| `payment_method` | ENUM | `card\|spei\|oxxo\|cash\|bank_transfer` |
| `payment_status` | ENUM | `pending\|pending_verification\|approved\|rejected\|cancelled\|expired` |
| `payment_reference` | TEXT | CLABE / OXXO ref / MP payment_id |
| `payment_proof_url` | TEXT | Customer-uploaded image for manual verification |
| `payment_approved_at` | TIMESTAMPTZ | |
| `whatsapp_sent_at` | TIMESTAMPTZ | Kitchen notification send time |
| `cancellation_reason` | TEXT | |
| `metadata` | JSONB | Full MP API response, raw webhook data |

**Indexes:** tenant+status, tenant+payment_status, tenant+created_at (DESC), tenant+customer_phone, tenant+payment_reference

---

### `order_items`
Line items. Snapshots product name and price at purchase time.

| Column | Type | Description |
|--------|------|-------------|
| `product_name` | TEXT | Snapshot — survives product edits |
| `unit_price_mxn` | NUMERIC(10,2) | Snapshot price at order time |
| `total_price_mxn` | NUMERIC(10,2) | unit_price × quantity + modifiers |
| `notes` | TEXT | Item-level special instructions |

---

### `order_item_modifiers`
Selected modifier options. Snapshots names at order time.

| Column | Type | Description |
|--------|------|-------------|
| `modifier_name` | TEXT | Snapshot: "Tamaño: Grande" |
| `option_name` | TEXT | Snapshot option name |
| `price_delta_mxn` | NUMERIC(10,2) | Price adder applied |

---

### `billing_usage_events`
Append-only metering log. Never updated, only inserted.

| Column | Type | Description |
|--------|------|-------------|
| `event_type` | ENUM | `whatsapp_sent\|order_processed\|storage_gb` |
| `quantity` | NUMERIC(12,4) | Amount of the event (msgs, orders, GB) |
| `metadata` | JSONB | Contextual data (order_id, message_id, etc.) |

---

## Views

### `tenant_monthly_usage`
Aggregated billing metrics per tenant per calendar month.

```sql
SELECT tenant_id, billing_month,
  whatsapp_messages, orders_processed, storage_gb_used
FROM tenant_monthly_usage
WHERE tenant_id = current_setting('app.current_tenant')::uuid;
```

---

## Functions

### `provision_new_tenant(p_name, p_slug, p_owner_email) → UUID`

Atomic tenant bootstrap. Creates in a single transaction:
1. `tenants` row with `starter` plan
2. `users` row with `owner` role
3. `locations` row (default location, `America/Mexico_City` timezone)
4. `categories` row ("Menú Principal", top-level)

Returns the new `tenant_id`. Rolls back entirely on any error.

---

## RLS Summary Table

| Table | Policy Name | Condition |
|-------|-------------|-----------|
| tenants | tenants_self_isolation | `id = app.current_tenant` |
| users | users_tenant_isolation | `tenant_id = app.current_tenant` |
| locations | locations_tenant_isolation | `tenant_id = app.current_tenant` |
| categories | categories_tenant_isolation | `tenant_id = app.current_tenant` |
| products | products_tenant_isolation | `tenant_id = app.current_tenant` |
| modifier_groups | modifier_groups_tenant_isolation | `tenant_id = app.current_tenant` |
| modifier_options | modifier_options_tenant_isolation | `tenant_id = app.current_tenant` |
| orders | orders_tenant_isolation | `tenant_id = app.current_tenant` |
| order_items | order_items_tenant_isolation | `tenant_id = app.current_tenant` |
| order_item_modifiers | order_item_modifiers_tenant_isolation | `tenant_id = app.current_tenant` |
| billing_usage_events | billing_usage_events_tenant_isolation | `tenant_id = app.current_tenant` |
