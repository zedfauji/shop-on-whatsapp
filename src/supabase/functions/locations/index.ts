/**
 * locations — Deno Edge Function
 *
 * CRUD API for tenant locations. All routes require a valid JWT with a
 * `tenant_id` claim (enforced by `withTenantContext`).
 *
 * Routes:
 *   GET    /locations           — List all active locations for the tenant
 *   POST   /locations           — Create a new location
 *   PATCH  /locations/:id       — Partial update of an existing location
 *   DELETE /locations/:id       — Soft-delete a location (sets deleted_at)
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { withTenantContext } from '../../middleware/tenantContext.ts';
import { createSupabaseClient } from '../../client.ts';
import type { Location } from '../../../types/location.ts';

// =============================================================================
// Validation schemas
// =============================================================================

const CreateSchema = z.object({
  name: z.string().min(1),
  address: z.string().min(1),
  phone: z.string().min(1),
  wasender_session_id: z.string().optional(),
});

const UpdateSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  phone: z.string().min(1).optional(),
  wasender_session_id: z.string().nullable().optional(),
});

// =============================================================================
// Helpers
// =============================================================================

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// =============================================================================
// Main handler
// =============================================================================

Deno.serve(
  withTenantContext(async (req: Request, ctx): Promise<Response> => {
    const supabase = createSupabaseClient();
    const url = new URL(req.url);
    const parts = url.pathname.split('/').filter(Boolean);
    // The last path segment is treated as the resource id for PATCH/DELETE.
    // When the URL is exactly /locations (or /functions/v1/locations), the last
    // segment is "locations" itself, which means no id was provided.
    const locationId = parts[parts.length - 1];
    const hasId = Boolean(locationId) && locationId !== 'locations';

    // -------------------------------------------------------------------------
    // GET /locations — list all active locations for this tenant
    // -------------------------------------------------------------------------
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('locations')
        .select('*')
        .eq('tenant_id', ctx.tenantId)
        .is('deleted_at', null)
        .order('name', { ascending: true });

      if (error) {
        console.error({ context: 'locations:GET', tenantId: ctx.tenantId, error: error.message });
        return jsonResponse({ error: error.message }, 500);
      }

      return jsonResponse({ locations: data as Location[] }, 200);
    }

    // -------------------------------------------------------------------------
    // POST /locations — create a new location
    // -------------------------------------------------------------------------
    if (req.method === 'POST') {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'invalid_json' }, 400);
      }

      const parsed = CreateSchema.safeParse(body);
      if (!parsed.success) {
        return jsonResponse({ error: 'validation_error', issues: parsed.error.issues }, 400);
      }

      const { data, error } = await supabase
        .from('locations')
        .insert({ ...parsed.data, tenant_id: ctx.tenantId })
        .select()
        .single();

      if (error) {
        console.error({ context: 'locations:POST', tenantId: ctx.tenantId, error: error.message });
        return jsonResponse({ error: error.message }, 500);
      }

      return jsonResponse(data as Location, 201);
    }

    // -------------------------------------------------------------------------
    // PATCH /locations/:id — partial update of an existing location
    // -------------------------------------------------------------------------
    if (req.method === 'PATCH' && hasId) {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return jsonResponse({ error: 'invalid_json' }, 400);
      }

      const parsed = UpdateSchema.safeParse(body);
      if (!parsed.success) {
        return jsonResponse({ error: 'validation_error', issues: parsed.error.issues }, 400);
      }

      const { data, error } = await supabase
        .from('locations')
        .update(parsed.data)
        .eq('id', locationId)
        .eq('tenant_id', ctx.tenantId)
        .is('deleted_at', null)
        .select()
        .single();

      if (error?.code === 'PGRST116') {
        return jsonResponse({ error: 'not_found' }, 404);
      }
      if (error) {
        console.error({
          context: 'locations:PATCH',
          tenantId: ctx.tenantId,
          locationId,
          error: error.message,
        });
        return jsonResponse({ error: error.message }, 500);
      }

      return jsonResponse(data as Location, 200);
    }

    // -------------------------------------------------------------------------
    // DELETE /locations/:id — soft-delete by setting deleted_at = NOW()
    // -------------------------------------------------------------------------
    if (req.method === 'DELETE' && hasId) {
      // Use .select('id') so the returned data array tells us whether a row
      // was actually matched (empty array means not found or already deleted).
      const { data, error } = await supabase
        .from('locations')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', locationId)
        .eq('tenant_id', ctx.tenantId)
        .is('deleted_at', null)
        .select('id');

      if (error) {
        console.error({
          context: 'locations:DELETE',
          tenantId: ctx.tenantId,
          locationId,
          error: error.message,
        });
        return jsonResponse({ error: error.message }, 500);
      }

      if (!data || data.length === 0) {
        return jsonResponse({ error: 'not_found' }, 404);
      }

      return new Response(null, { status: 204 });
    }

    // -------------------------------------------------------------------------
    // Fallthrough — method not supported
    // -------------------------------------------------------------------------
    return jsonResponse({ error: 'method_not_allowed' }, 405);
  }),
);
