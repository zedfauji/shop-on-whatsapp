/**
 * Authentication middleware for Tapatío Edge Functions.
 *
 * Validates the Bearer JWT supplied in the `Authorization` header,
 * extracts multi-tenant claims from `app_metadata`, and returns a
 * strongly-typed `TenantContext` that downstream handlers can rely on.
 *
 * Error contract:
 *   - Missing / malformed header  → `Response` with status 401
 *   - Invalid / expired token     → `Response` with status 401
 *   - Token missing `tenant_id`   → `Response` with status 403
 */

import { createSupabaseClient } from '../client.ts';
import type { TenantContext } from '../../types/jwt.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Dependency injection seam (used by unit tests to avoid live network calls)
// ---------------------------------------------------------------------------

/**
 * Factory function that produces a Supabase client.
 * In production this is always `createSupabaseClient`.
 * Tests replace it via `_setSupabaseClientFactory` to inject fakes.
 */
let _supabaseClientFactory: () => SupabaseClient = createSupabaseClient;

/**
 * Overrides the Supabase client factory.
 *
 * INTENDED FOR UNIT TESTS ONLY. Do not call this in production code.
 *
 * @param factory - A zero-argument function returning a (possibly fake) client
 */
export function _setSupabaseClientFactory(factory: () => SupabaseClient): void {
  _supabaseClientFactory = factory;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Extracts the raw Bearer token string from the `Authorization` header.
 *
 * @param req - The incoming HTTP request
 * @returns The bare token string (without the "Bearer " prefix)
 * @throws {Response} 401 if the header is absent or not a Bearer token
 */
function extractBearerToken(req: Request): string {
  const authHeader = req.headers.get('Authorization');

  if (!authHeader) {
    console.error({
      context: 'extractBearerToken',
      error: 'Missing Authorization header',
    });
    throw new Response(
      JSON.stringify({
        error: 'Unauthorized',
        message: 'Missing Authorization header',
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    console.error({
      context: 'extractBearerToken',
      error: 'Malformed Authorization header — expected "Bearer <token>"',
    });
    throw new Response(
      JSON.stringify({
        error: 'Unauthorized',
        message: 'Authorization header must use Bearer scheme',
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }

  return parts[1];
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Validates the JWT from the request and returns a `TenantContext`.
 *
 * Steps performed:
 *   1. Extract Bearer token from `Authorization` header
 *   2. Verify the token with `supabase.auth.getUser(token)`
 *   3. Assert `tenant_id` claim exists in `app_metadata`
 *   4. Return a fully typed `TenantContext`
 *
 * @param req - The incoming HTTP request carrying the JWT
 * @returns Resolved `TenantContext` for the authenticated user
 * @throws {Response} 401 for missing / invalid / expired tokens
 * @throws {Response} 403 for tokens missing the `tenant_id` claim
 */
export async function extractTenantContext(req: Request): Promise<TenantContext> {
  const token = extractBearerToken(req);

  const supabase = _supabaseClientFactory();

  let userId: string;
  let appMetadata: Record<string, unknown>;

  try {
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data.user) {
      console.error({
        context: 'extractTenantContext',
        error: error?.message ?? 'No user returned from token verification',
      });
      throw new Response(
        JSON.stringify({
          error: 'Unauthorized',
          message: 'Invalid or expired token',
        }),
        {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    userId = data.user.id;
    appMetadata = data.user.app_metadata as Record<string, unknown>;
  } catch (err) {
    // Re-throw Response objects directly; wrap unexpected errors as 401
    if (err instanceof Response) {
      throw err;
    }
    console.error({ context: 'extractTenantContext', error: err });
    throw new Response(
      JSON.stringify({
        error: 'Unauthorized',
        message: 'Token verification failed',
      }),
      {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }

  // -------------------------------------------------------------------------
  // Validate required tenant claim
  // -------------------------------------------------------------------------

  const tenantId = appMetadata['tenant_id'];
  if (typeof tenantId !== 'string' || tenantId.trim() === '') {
    console.error({
      context: 'extractTenantContext',
      error: 'JWT app_metadata missing tenant_id claim',
      userId,
    });
    throw new Response(
      JSON.stringify({
        error: 'Forbidden',
        message: 'Token is missing required tenant_id claim',
      }),
      {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  }

  // -------------------------------------------------------------------------
  // Extract optional / defaultable claims
  // -------------------------------------------------------------------------

  const rawRole = appMetadata['role'];
  const role: TenantContext['role'] =
    rawRole === 'owner' || rawRole === 'manager' || rawRole === 'staff'
      ? rawRole
      : 'staff'; // Safest default — least privilege

  const rawLocationIds = appMetadata['location_ids'];
  const locationIds: string[] = Array.isArray(rawLocationIds)
    ? rawLocationIds.filter((id): id is string => typeof id === 'string')
    : [];

  return {
    tenantId,
    userId,
    role,
    locationIds,
  };
}
