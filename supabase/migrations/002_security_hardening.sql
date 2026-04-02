-- =============================================================================
-- Sprint 2: Security Hardening
-- Migration: 002_security_hardening.sql
-- Ticket: SEC-02-001
-- =============================================================================

-- Revoke direct set_tenant_context access from non-service roles.
-- Authenticated and anon users were previously granted EXECUTE on this function
-- (see 001_initial_schema.sql line 450), allowing any authenticated client to
-- arbitrarily set tenant context and bypass RLS isolation. This must only be
-- callable via service_role (Edge Functions using the service key).
REVOKE EXECUTE ON FUNCTION set_tenant_context(UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION set_tenant_context(UUID) FROM anon;

-- Only service_role retains access (used by Edge Functions via service key)
GRANT EXECUTE ON FUNCTION set_tenant_context(UUID) TO service_role;

-- =============================================================================
-- Sprint 1 Tech Debt: Add wasender_session_id to locations
-- Required to track the WaSender session associated with each location's
-- WhatsApp number for outbound message routing.
-- =============================================================================
ALTER TABLE locations ADD COLUMN IF NOT EXISTS wasender_session_id TEXT;

-- =============================================================================
-- Schema update: orders.payment_method — add 'card' to allowed values
-- NOTE: The initial schema (001) defined payment_method as a PostgreSQL ENUM
-- type that already includes 'card'. The CHECK constraint statements below
-- are a no-op safety net in case a future migration switches this column to
-- TEXT with a CHECK constraint. The ENUM type already includes 'card', so no
-- ALTER TYPE is needed. If the column is TEXT-based, the constraint below
-- will enforce the correct set.
-- =============================================================================
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_method_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_method_check
  CHECK (payment_method IN ('spei', 'oxxo', 'cash', 'bank_transfer', 'card'));
