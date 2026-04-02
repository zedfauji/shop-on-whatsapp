/**
 * onboard-tenant — Deno Edge Function
 *
 * Public endpoint (no JWT auth required) that provisions a new tenant end-to-end:
 *  1. Validates the request body with Zod.
 *  2. Checks slug uniqueness against the tenants table.
 *  3. Creates a Supabase Auth user (email confirmed immediately).
 *  4. Calls the provision_new_tenant() RPC to create tenant + owner membership.
 *  5. Signs the user in to obtain a JWT + refresh token.
 *  6. Returns 201 with OnboardTenantResponse.
 *  7. On any error after user creation: cleans up the orphan auth user, then returns 500.
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { createSupabaseClient } from '../../client.ts';
import type {
  OnboardTenantResponse,
  TenantProvisionResult,
} from '../../../types/tenant.ts';

// =============================================================================
// CORS headers — applied to every response (preflight + actual)
// =============================================================================

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// =============================================================================
// Zod schema
// =============================================================================

const OnboardTenantSchema = z.object({
  slug: z
    .string()
    .regex(/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/, {
      message:
        'slug must be 3-40 characters, lowercase alphanumeric and hyphens, no leading or trailing hyphens',
    }),
  business_name: z.string().min(2).max(100),
  owner_email: z.string().email(),
  owner_password: z.string().min(8),
  owner_phone: z.string().regex(/^\+52\d{10}$/, {
    message: 'owner_phone must be in +52XXXXXXXXXX format',
  }),
  plan: z.literal('starter'),
});

type OnboardTenantParsed = z.infer<typeof OnboardTenantSchema>;

// =============================================================================
// Helpers
// =============================================================================

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  });
}

function errorResponse(status: number, error: string): Response {
  return jsonResponse({ error }, status);
}

// =============================================================================
// Main handler
// =============================================================================

Deno.serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: CORS_HEADERS,
    });
  }

  if (req.method !== 'POST') {
    return errorResponse(405, 'method_not_allowed');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 1: Parse + validate request body
  // ─────────────────────────────────────────────────────────────────────────
  let body: OnboardTenantParsed;
  try {
    const raw: unknown = await req.json();
    const parseResult = OnboardTenantSchema.safeParse(raw);
    if (!parseResult.success) {
      const firstIssue = parseResult.error.issues[0];
      const fieldPath =
        firstIssue.path.length > 0 ? firstIssue.path.join('.') + ': ' : '';
      return errorResponse(400, `${fieldPath}${firstIssue.message}`);
    }
    body = parseResult.data;
  } catch (parseErr) {
    console.error({ context: 'onboard-tenant:parseBody', error: parseErr });
    return errorResponse(400, 'invalid_request_body');
  }

  const supabase = createSupabaseClient();

  // ─────────────────────────────────────────────────────────────────────────
  // Step 2: Check slug uniqueness
  // ─────────────────────────────────────────────────────────────────────────
  try {
    const { data: existing, error: slugErr } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', body.slug)
      .maybeSingle<{ id: string }>();

    if (slugErr) {
      console.error({ context: 'onboard-tenant:checkSlug', error: slugErr });
      return errorResponse(500, 'internal_error');
    }
    if (existing) {
      return errorResponse(409, 'slug_taken');
    }
  } catch (err) {
    console.error({ context: 'onboard-tenant:checkSlug:unexpected', error: err });
    return errorResponse(500, 'internal_error');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 3: Create Supabase Auth user
  // ─────────────────────────────────────────────────────────────────────────
  let userId: string;
  try {
    const { data: authData, error: authErr } =
      await supabase.auth.admin.createUser({
        email: body.owner_email,
        password: body.owner_password,
        email_confirm: true,
      });

    if (authErr || !authData.user) {
      console.error({
        context: 'onboard-tenant:createUser',
        error: authErr,
      });
      // Distinguish duplicate-email from other errors
      if (authErr?.message?.toLowerCase().includes('already')) {
        return errorResponse(409, 'email_taken');
      }
      return errorResponse(500, 'internal_error');
    }
    userId = authData.user.id;
  } catch (err) {
    console.error({ context: 'onboard-tenant:createUser:unexpected', error: err });
    return errorResponse(500, 'internal_error');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // All subsequent errors must clean up the orphan auth user.
  // ─────────────────────────────────────────────────────────────────────────
  async function cleanupUser(): Promise<void> {
    const { error: deleteErr } = await supabase.auth.admin.deleteUser(userId);
    if (deleteErr) {
      console.error({
        context: 'onboard-tenant:cleanupUser',
        userId,
        error: deleteErr,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 4: Call provision_new_tenant() RPC
  // ─────────────────────────────────────────────────────────────────────────
  let tenantId: string;
  try {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      'provision_new_tenant',
      {
        p_slug: body.slug,
        p_business_name: body.business_name,
        p_owner_user_id: userId,
        p_owner_email: body.owner_email,
        p_owner_phone: body.owner_phone,
      },
    );

    if (rpcErr || !rpcData) {
      console.error({
        context: 'onboard-tenant:provisionRpc',
        error: rpcErr,
      });
      await cleanupUser();
      return errorResponse(500, 'internal_error');
    }

    const result = rpcData as TenantProvisionResult;
    tenantId = result.tenant_id;
  } catch (err) {
    console.error({ context: 'onboard-tenant:provisionRpc:unexpected', error: err });
    await cleanupUser();
    return errorResponse(500, 'internal_error');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 5: Sign in to obtain access_token + refresh_token
  // ─────────────────────────────────────────────────────────────────────────
  let accessToken: string;
  let refreshToken: string;
  try {
    const { data: signInData, error: signInErr } =
      await supabase.auth.signInWithPassword({
        email: body.owner_email,
        password: body.owner_password,
      });

    if (signInErr || !signInData.session) {
      console.error({
        context: 'onboard-tenant:signIn',
        error: signInErr,
      });
      await cleanupUser();
      return errorResponse(500, 'internal_error');
    }

    accessToken = signInData.session.access_token;
    refreshToken = signInData.session.refresh_token;
  } catch (err) {
    console.error({ context: 'onboard-tenant:signIn:unexpected', error: err });
    await cleanupUser();
    return errorResponse(500, 'internal_error');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step 6: Return success
  // ─────────────────────────────────────────────────────────────────────────
  const responseBody: OnboardTenantResponse = {
    tenant_id: tenantId,
    user_id: userId,
    slug: body.slug,
    access_token: accessToken,
    refresh_token: refreshToken,
  };

  return jsonResponse(responseBody, 201);
});
