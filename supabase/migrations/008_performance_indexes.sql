-- Migration 008: Performance indexes for analytics and order queue queries
--
-- Uses CREATE INDEX CONCURRENTLY to avoid table locks during deployment.
-- All indexes are idempotent (IF NOT EXISTS).

-- Supports: analytics date-range queries, order queue filtering by date
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_tenant_created
  ON orders (tenant_id, created_at DESC);

-- Supports: admin order queue filtering by status (pending/confirmed/etc.)
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_tenant_status
  ON orders (tenant_id, status);

-- Supports: billing aggregator monthly rollup queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_billing_usage_tenant_ts
  ON billing_usage_events (tenant_id, created_at DESC);

-- Supports: menu builder product listing by category
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_products_tenant_category
  ON products (tenant_id, category_id);
