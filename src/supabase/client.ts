/**
 * Shared Supabase client for Edge Functions.
 *
 * Uses the service role key so it can bypass RLS when needed for
 * administrative operations such as calling `set_tenant_context`.
 * Never expose this client or the service role key to the browser.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Creates and returns a Supabase client configured for server-side use.
 *
 * Reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the runtime
 * environment. Both variables must be present; missing values throw
 * immediately so misconfigured deployments fail fast.
 *
 * @throws {Error} if either environment variable is absent
 */
export function createSupabaseClient(): SupabaseClient {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl) {
    throw new Error('Missing required environment variable: SUPABASE_URL');
  }
  if (!serviceRoleKey) {
    throw new Error(
      'Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY',
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      // Disable auto-refresh and session persistence for stateless Edge Functions
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
