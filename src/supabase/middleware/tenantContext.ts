/**
 * Tenant-context middleware for Tapatío Edge Functions.
 *
 * `withTenantContext` wraps any Edge Function handler and guarantees that:
 *   1. The incoming JWT is valid and carries a `tenant_id` claim.
 *   2. The Postgres session variable `app.current_tenant` is set to that
 *      `tenant_id` before the handler is called, so every RLS policy in
 *      `001_initial_schema.sql` evaluates against the correct tenant.
 *   3. All errors are caught, structured-logged, and re-thrown as HTTP
 *      `Response` objects so the Deno HTTP runtime returns proper JSON.
 *
 * Usage:
 * ```ts
 * import { withTenantContext } from '../middleware/tenantContext.ts';
 *
 * const handler = withTenantContext(async (req, ctx) => {
 *   // ctx.tenantId is guaranteed to match app.current_tenant in the DB session
 *   const { data } = await supabase.from('orders').select('*');
 *   return new Response(JSON.stringify(data), { status: 200 });
 * });
 *
 * Deno.serve(handler);
 * ```
 */

import { extractTenantContext, _setSupabaseClientFactory } from './auth.ts';
import { createSupabaseClient } from '../client.ts';
import type { TenantContext } from '../../types/jwt.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

// Re-export the test seam so consumers only need to import from one place.
export { _setSupabaseClientFactory };

// ---------------------------------------------------------------------------
// Dependency injection seam for the tenantContext module's own client usage
// ---------------------------------------------------------------------------

let _tenantCtxClientFactory: () => SupabaseClient = createSupabaseClient;

/**
 * Overrides the Supabase client factory used by `withTenantContext` for the
 * `set_tenant_context` RPC call.
 *
 * INTENDED FOR UNIT TESTS ONLY. Do not call this in production code.
 *
 * @param factory - A zero-argument function returning a (possibly fake) client
 */
export function _setTenantCtxClientFactory(factory: () => SupabaseClient): void {
  _tenantCtxClientFactory = factory;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Higher-order function that wraps an Edge Function handler with full
 * multi-tenant JWT validation and RLS context injection.
 *
 * @template T - The return type of the inner handler (typically `Response`)
 * @param handler - The Edge Function handler to wrap
 * @returns A new function `(req: Request) => Promise<T>` safe to pass to
 *   `Deno.serve()` or any Supabase Edge Function entry point
 */
export function withTenantContext<T>(
  handler: (req: Request, ctx: TenantContext) => Promise<T>,
): (req: Request) => Promise<T> {
  return async (req: Request): Promise<T> => {
    try {
      // -------------------------------------------------------------------
      // Step 1 — Authenticate and extract tenant context from the JWT
      // -------------------------------------------------------------------
      const ctx = await extractTenantContext(req);

      // -------------------------------------------------------------------
      // Step 2 — Inject tenant into the Postgres session so RLS policies
      //           that call `current_setting('app.current_tenant')` resolve
      //           to the correct UUID before any query runs.
      // -------------------------------------------------------------------
      const supabase = _tenantCtxClientFactory();

      const { error: rpcError } = await supabase.rpc('set_tenant_context', {
        p_tenant_id: ctx.tenantId,
      });

      if (rpcError) {
        console.error({
          context: 'withTenantContext',
          error: rpcError.message,
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          step: 'set_tenant_context RPC',
        });
        throw new Response(
          JSON.stringify({
            error: 'Internal Server Error',
            message: 'Failed to establish tenant database context',
          }),
          {
            status: 500,
            headers: { 'Content-Type': 'application/json' },
          },
        );
      }

      // -------------------------------------------------------------------
      // Step 3 — Delegate to the actual handler
      // -------------------------------------------------------------------
      return await handler(req, ctx);
    } catch (err) {
      // Re-throw Response objects (401 / 403 / 500) as-is; they are already
      // properly formatted for the HTTP runtime.
      if (err instanceof Response) {
        throw err;
      }

      // Unexpected non-Response errors: log and convert to 500.
      console.error({ context: 'withTenantContext', error: err });
      throw new Response(
        JSON.stringify({
          error: 'Internal Server Error',
          message: 'An unexpected error occurred',
        }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }
  };
}
