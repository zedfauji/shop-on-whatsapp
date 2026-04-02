/**
 * Unit tests for the tenant-context middleware.
 *
 * Test runner: Deno (run with `deno test src/tests/unit/tenantContext.test.ts`)
 *
 * Each test injects a fake Supabase client via the `_setSupabaseClientFactory`
 * and `_setTenantCtxClientFactory` seams so no live network calls are made.
 * The tests assert on the observable contract: the shape of the thrown
 * `Response` object and the contents of the resolved `TenantContext`.
 */

import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import {
  extractTenantContext,
  _setSupabaseClientFactory,
} from '../../supabase/middleware/auth.ts';
import {
  withTenantContext,
  _setTenantCtxClientFactory,
} from '../../supabase/middleware/tenantContext.ts';
import type { TenantContext } from '../../types/jwt.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Builds a minimal Request with the given Authorization header value. */
function makeRequest(authHeader?: string): Request {
  const headers = new Headers();
  if (authHeader !== undefined) {
    headers.set('Authorization', authHeader);
  }
  return new Request('https://example.com/api/test', {
    method: 'GET',
    headers,
  });
}

interface FakeSupabaseOptions {
  userId?: string;
  appMetadata?: Record<string, unknown>;
  authError?: { message: string };
  rpcError?: { message: string } | null;
}

/**
 * Returns a fake Supabase client shaped like the real one but never making
 * network calls. Cast to `SupabaseClient` so the type system is satisfied
 * without weakening strictness in production code.
 */
function fakeSupabase(options: FakeSupabaseOptions): SupabaseClient {
  return {
    auth: {
      getUser: (_token: string) => {
        if (options.authError) {
          return Promise.resolve({
            data: { user: null },
            error: options.authError,
          });
        }
        return Promise.resolve({
          data: {
            user: {
              id: options.userId ?? 'user-uuid-default',
              app_metadata: options.appMetadata ?? {},
            },
          },
          error: null,
        });
      },
    },
    rpc: (_fn: string, _args: Record<string, string>) =>
      Promise.resolve({ error: options.rpcError ?? null }),
  } as unknown as SupabaseClient;
}

/**
 * Installs the same fake client into both module-level factories so both
 * `extractTenantContext` (auth lookup) and `withTenantContext` (RPC call)
 * use the stub.
 */
function installFake(options: FakeSupabaseOptions): void {
  const factory = () => fakeSupabase(options);
  _setSupabaseClientFactory(factory);
  _setTenantCtxClientFactory(factory);
}

// ---------------------------------------------------------------------------
// Tests — extractTenantContext
// ---------------------------------------------------------------------------

Deno.test('extractTenantContext — missing Authorization header → 401', async () => {
  const req = makeRequest(); // No header at all

  const thrown = await assertRejects(
    () => extractTenantContext(req),
    Response,
  );

  assertEquals(thrown.status, 401);
  const body = (await thrown.json()) as { error: string };
  assertEquals(body.error, 'Unauthorized');
});

Deno.test('extractTenantContext — non-Bearer Authorization header → 401', async () => {
  const req = makeRequest('Basic dXNlcjpwYXNz');

  const thrown = await assertRejects(
    () => extractTenantContext(req),
    Response,
  );

  assertEquals(thrown.status, 401);
  const body = (await thrown.json()) as { error: string };
  assertEquals(body.error, 'Unauthorized');
});

Deno.test('extractTenantContext — expired / invalid JWT (Supabase returns error) → 401', async () => {
  installFake({ authError: { message: 'token is expired' } });

  const req = makeRequest('Bearer expired.jwt.token');

  const thrown = await assertRejects(
    () => extractTenantContext(req),
    Response,
  );

  assertEquals(thrown.status, 401);
  const body = (await thrown.json()) as { error: string };
  assertEquals(body.error, 'Unauthorized');
});

Deno.test('extractTenantContext — JWT missing tenant_id claim → 403', async () => {
  installFake({
    userId: 'user-uuid-5678',
    appMetadata: { role: 'staff', location_ids: [] },
    // No tenant_id in appMetadata
  });

  const req = makeRequest('Bearer valid.but.incomplete');

  const thrown = await assertRejects(
    () => extractTenantContext(req),
    Response,
  );

  assertEquals(thrown.status, 403);
  const body = (await thrown.json()) as { error: string };
  assertEquals(body.error, 'Forbidden');
});

Deno.test('extractTenantContext — valid JWT with correct tenant_id → TenantContext returned', async () => {
  const expectedTenantId = 'tenant-uuid-abcd-1234';
  const expectedUserId = 'user-uuid-efgh-5678';

  installFake({
    userId: expectedUserId,
    appMetadata: {
      tenant_id: expectedTenantId,
      role: 'manager',
      location_ids: ['loc-uuid-1', 'loc-uuid-2'],
    },
  });

  const req = makeRequest('Bearer valid.complete.jwt');
  const ctx = await extractTenantContext(req);

  assertEquals(ctx.tenantId, expectedTenantId);
  assertEquals(ctx.userId, expectedUserId);
  assertEquals(ctx.role, 'manager');
  assertEquals(ctx.locationIds, ['loc-uuid-1', 'loc-uuid-2']);
});

Deno.test('extractTenantContext — valid JWT with role=owner and absent location_ids → defaults to []', async () => {
  installFake({
    userId: 'user-owner-001',
    appMetadata: {
      tenant_id: 'tenant-owner-uuid',
      role: 'owner',
      // location_ids intentionally absent
    },
  });

  const req = makeRequest('Bearer owner.token');
  const ctx = await extractTenantContext(req);

  assertEquals(ctx.role, 'owner');
  assertEquals(ctx.locationIds, []);
});

Deno.test('extractTenantContext — unknown role in JWT → defaults to staff (least privilege)', async () => {
  installFake({
    userId: 'user-unknown-role',
    appMetadata: {
      tenant_id: 'tenant-role-test',
      role: 'superadmin', // Not a valid Tapatío role
      location_ids: [],
    },
  });

  const req = makeRequest('Bearer unknown.role.token');
  const ctx = await extractTenantContext(req);

  assertEquals(ctx.role, 'staff');
});

// ---------------------------------------------------------------------------
// Tests — withTenantContext
// ---------------------------------------------------------------------------

Deno.test('withTenantContext — calls handler with correct TenantContext and sets RLS context', async () => {
  const expectedTenantId = 'tenant-wth-uuid';
  const expectedUserId = 'user-wth-uuid';

  installFake({
    userId: expectedUserId,
    appMetadata: {
      tenant_id: expectedTenantId,
      role: 'staff',
      location_ids: ['loc-001'],
    },
    rpcError: null,
  });

  let capturedCtx: TenantContext | null = null;

  const handler = withTenantContext(async (_req: Request, ctx: TenantContext) => {
    capturedCtx = ctx;
    return new Response('OK', { status: 200 });
  });

  const req = makeRequest('Bearer valid.staff.token');
  const response = await handler(req);

  assertEquals(response.status, 200);
  assertEquals(capturedCtx?.tenantId, expectedTenantId);
  assertEquals(capturedCtx?.userId, expectedUserId);
  assertEquals(capturedCtx?.role, 'staff');
  assertEquals(capturedCtx?.locationIds, ['loc-001']);
});

Deno.test('withTenantContext — set_tenant_context RPC failure → 500', async () => {
  installFake({
    userId: 'user-rpc-fail',
    appMetadata: {
      tenant_id: 'tenant-rpc-fail',
      role: 'owner',
      location_ids: [],
    },
    rpcError: { message: 'connection refused' },
  });

  const handler = withTenantContext(async () => new Response('should not reach'));
  const req = makeRequest('Bearer valid.but.rpc.fails');

  const thrown = await assertRejects(() => handler(req), Response);

  assertEquals(thrown.status, 500);
  const body = (await thrown.json()) as { error: string };
  assertEquals(body.error, 'Internal Server Error');
});

Deno.test('withTenantContext — propagates 401 from extractTenantContext for expired JWT', async () => {
  installFake({ authError: { message: 'JWT expired' } });

  const handler = withTenantContext(async () => new Response('should not reach'));
  const req = makeRequest('Bearer expired.token');

  const thrown = await assertRejects(() => handler(req), Response);

  assertEquals(thrown.status, 401);
});

Deno.test('withTenantContext — propagates 403 from extractTenantContext for missing tenant_id', async () => {
  installFake({
    userId: 'user-no-tenant',
    appMetadata: { role: 'staff' },
    // No tenant_id
  });

  const handler = withTenantContext(async () => new Response('should not reach'));
  const req = makeRequest('Bearer no.tenant.token');

  const thrown = await assertRejects(() => handler(req), Response);

  assertEquals(thrown.status, 403);
});
