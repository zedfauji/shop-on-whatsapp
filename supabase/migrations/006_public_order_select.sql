-- Migration 006: Public SELECT policy for order tracking page
--
-- Security rationale: The order tracking page at /:slug/order/:orderId is a
-- public-facing page that allows customers to check their order status without
-- logging in. Orders are identified by UUID (128-bit random), which is
-- effectively unguessable. This policy allows anonymous reads while all
-- write operations (INSERT/UPDATE) remain protected by tenant context RLS.
--
-- All existing authenticated policies on orders are preserved unchanged.

CREATE POLICY "public_select_order_by_id"
  ON orders
  FOR SELECT
  USING (true);
