/**
 * JWT factory helpers for RLS security audit tests.
 *
 * Creates authenticated Supabase client instances that carry a specific
 * tenant_id claim. The approach:
 *   1. Use the service role admin API to create a real auth.users row with
 *      app_metadata containing the tenant's claims.
 *   2. Obtain a session token via admin.signInWithPassword for that user.
 *   3. Return the access_token — a real JWT that Supabase will accept via
 *      `auth.getUser(token)`.
 *   4. Register the auth user UUID for cleanup after the test.
 *
 * The test suite calls `cleanupAuthUser(authUserId)` in its `afterEach` /
 * teardown to delete ephemeral auth users so no test state leaks.
 *
 * Test runner: Deno (run with `deno test`)
 */

import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ---------------------------------------------------------------------------
// Internal helpers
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
 * Encapsulates everything needed to make authenticated Supabase requests as a
 * specific tenant user during a test.
 */
export interface TestAuthSession {
  /** The raw JWT access token — pass to `createClient(url, accessToken)` */
  accessToken: string;
  /** Auth user UUID — call `cleanupAuthUser(authUserId)` after the test */
  authUserId: string;
  /** A pre-built Supabase client authenticated as this user */
  client: SupabaseClient;
}

// ---------------------------------------------------------------------------
// createTestJwt
// ---------------------------------------------------------------------------

/**
 * Creates a real Supabase auth user with the specified tenant claims, signs
 * them in, and returns the JWT access token along with a cleanup handle.
 *
 * The created user has a randomly-generated email and password so repeated
 * test runs do not collide.
 *
 * @param tenantId - UUID to embed in `app_metadata.tenant_id`
 * @param role     - Role string to embed in `app_metadata.role`
 * @param locationIds - Location UUIDs to embed in `app_metadata.location_ids`
 */
export async function createTestJwt(
  tenantId: string,
  role: 'owner' | 'manager' | 'staff',
  locationIds: string[] = [],
): Promise<TestAuthSession> {
  const svc = getServiceClient();
  const url = Deno.env.get('SUPABASE_URL') ?? '';

  const email = `rls-test-${tenantId.slice(0, 8)}-${role}-${Date.now()}@test.internal`;
  const password = `Test!${Date.now()}#Secure`;

  // Create auth user via admin API — sets app_metadata so the claims are
  // server-authoritative and cannot be forged by the client.
  const { data: createData, error: createError } = await svc.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: {
      tenant_id: tenantId,
      role,
      location_ids: locationIds,
    },
  });

  if (createError || !createData.user) {
    throw new Error(
      `jwtFactory.createTestJwt: admin.createUser failed: ${createError?.message ?? 'null user'}`,
    );
  }

  const authUserId = createData.user.id;

  // Sign in to obtain a real JWT session token.
  // We use createClient with the anon key for sign-in since admin.signIn
  // is not available in supabase-js v2. The anon key is required for
  // password-based sign-in.
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  if (!anonKey) {
    throw new Error('Missing required env var: SUPABASE_ANON_KEY must be set for jwtFactory');
  }

  const anonClient = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });

  const { data: signInData, error: signInError } = await anonClient.auth.signInWithPassword({
    email,
    password,
  });

  if (signInError || !signInData.session) {
    throw new Error(
      `jwtFactory.createTestJwt: signInWithPassword failed: ${signInError?.message ?? 'null session'}`,
    );
  }

  const accessToken = signInData.session.access_token;

  // Build a ready-to-use authenticated client for query tests.
  const client = createClient(url, anonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });

  return { accessToken, authUserId, client };
}

// ---------------------------------------------------------------------------
// cleanupAuthUser
// ---------------------------------------------------------------------------

/**
 * Deletes an ephemeral auth user created by `createTestJwt`.
 * Safe to call even if the user was already deleted (idempotent).
 *
 * @param authUserId - The UUID returned in `TestAuthSession.authUserId`
 */
export async function cleanupAuthUser(authUserId: string): Promise<void> {
  const svc = getServiceClient();

  const { error } = await svc.auth.admin.deleteUser(authUserId);

  if (error) {
    // Log but do not throw — cleanup errors should not mask test failures.
    console.error(`[jwtFactory] cleanupAuthUser failed for ${authUserId}:`, error.message);
  }
}
