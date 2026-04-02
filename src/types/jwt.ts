/**
 * JWT type definitions for Tapatío POS multi-tenant authentication.
 *
 * These claims are injected by a Supabase Auth hook at sign-in time and
 * are embedded inside the JWT's `app_metadata` block so they are
 * server-authoritative (not user-writable).
 */

/**
 * Custom claims that every Tapatío JWT carries beyond the standard OIDC set.
 * Stored in `user.app_metadata` by the Auth hook and re-read by the
 * `extractTenantContext` middleware on every request.
 */
export interface TapatioJwtClaims {
  /** auth.uid() — the Supabase Auth user UUID */
  sub: string;
  /** UUID of the tenant this user belongs to */
  tenant_id: string;
  /** Business role — controls what the user is allowed to do within their tenant */
  role: 'owner' | 'manager' | 'staff';
  /** UUIDs of the locations this user may access */
  location_ids: string[];
  /** Issued-at time (Unix epoch seconds) */
  iat: number;
  /** Expiration time (Unix epoch seconds) */
  exp: number;
}

/**
 * Resolved, validated tenant context produced by `extractTenantContext`.
 * Passed into every Edge Function handler after the middleware has verified
 * the JWT and set `app.current_tenant` in the database session.
 */
export interface TenantContext {
  /** UUID of the authenticated tenant */
  tenantId: string;
  /** UUID of the authenticated user (auth.uid()) */
  userId: string;
  /** Business role of the authenticated user */
  role: TapatioJwtClaims['role'];
  /** UUIDs of locations accessible to this user */
  locationIds: string[];
}
