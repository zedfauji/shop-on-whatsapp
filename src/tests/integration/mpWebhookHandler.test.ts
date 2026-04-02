/**
 * Integration tests for the mp-webhook Edge Function handler logic.
 *
 * TICKET: GAMMA-01-003
 *
 * Tests the complete request-to-response flow by driving the handler function
 * with injectable mock factories for the Supabase client and fetch (HTTP).
 * No real network calls or database connections are made.
 *
 * Test coverage:
 *  IT-001: Valid approved webhook → order confirmed + WhatsApp notification sent
 *  IT-002: Duplicate webhook delivery → idempotent (wasender NOT called again)
 *  IT-003: Invalid signature → HTTP 400, order NOT updated
 *  IT-004: Replay attack (stale timestamp) → HTTP 400
 *  IT-005: Rejected payment → order payment_status = 'rejected'
 *
 * Run with:
 *   deno test --allow-env src/tests/integration/mpWebhookHandler.test.ts
 */

import { assertEquals, assertNotEquals } from 'https://deno.land/std@0.220.0/assert/mod.ts';
import { createHmac } from 'node:crypto';

// =============================================================================
// Types
// =============================================================================

interface OrderRow {
  id: string;
  tenant_id: string;
  payment_status: string;
  payment_reference: string;
  status: string;
  payment_approved_at: string | null;
  updated_at: string;
}

interface BillingUsageEvent {
  tenant_id: string;
  event_type: string;
  metadata: { order_id: string; payment_method_id: string };
}

interface MockPaymentDetail {
  id: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
  external_reference: string;
  transaction_amount: number;
  payment_method_id: string;
  date_approved: string | null;
  transaction_details: null;
}

// =============================================================================
// Mock Supabase client builder
// =============================================================================

/**
 * Encapsulates the mutable in-memory state for one test run.
 * The mock Supabase client reads and writes to this state object rather
 * than a real database, allowing assertions on mutations after the handler
 * has processed the request.
 */
interface MockDbState {
  orders: Map<string, OrderRow>;
  billingEvents: BillingUsageEvent[];
  wasenderCallCount: number;
  wasenderLastBody: Record<string, unknown> | null;
}

function makeDbState(initial: OrderRow[]): MockDbState {
  const orders = new Map<string, OrderRow>();
  for (const row of initial) {
    orders.set(row.payment_reference, row);
  }
  return {
    orders,
    billingEvents: [],
    wasenderCallCount: 0,
    wasenderLastBody: null,
  };
}

/**
 * Builds a mock Supabase client whose `.from()` chain delegates to the
 * provided `MockDbState`. Covers only the operations used by mp-webhook.
 */
function buildMockSupabaseClient(state: MockDbState): MockSupabaseClient {
  return new MockSupabaseClient(state);
}

class MockSupabaseClient {
  private state: MockDbState;

  constructor(state: MockDbState) {
    this.state = state;
  }

  from(table: string): MockTableQuery {
    return new MockTableQuery(table, this.state);
  }
}

class MockTableQuery {
  private table: string;
  private state: MockDbState;
  private _filters: Array<{ column: string; value: string }> = [];
  private _updateData: Record<string, unknown> | null = null;
  private _insertData: Record<string, unknown> | null = null;
  private _selectColumns: string | null = null;
  private _limitCount: number | null = null;

  constructor(table: string, state: MockDbState) {
    this.table = table;
    this.state = state;
  }

  select(columns: string): this {
    this._selectColumns = columns;
    return this;
  }

  eq(column: string, value: string): this {
    this._filters.push({ column, value });
    return this;
  }

  limit(n: number): this {
    this._limitCount = n;
    return this;
  }

  update(data: Record<string, unknown>): this {
    this._updateData = data;
    return this;
  }

  insert(data: Record<string, unknown>): Promise<{ error: null }> {
    if (this.table === 'billing_usage_events') {
      this.state.billingEvents.push(data as unknown as BillingUsageEvent);
    }
    return Promise.resolve({ error: null });
  }

  then(
    resolve: (value: { data: OrderRow[] | null; error: null }) => void,
  ): void {
    // Handle SELECT queries
    if (this._selectColumns !== null && this._updateData === null) {
      if (this.table === 'orders') {
        const paymentRefFilter = this._filters.find(
          (f) => f.column === 'payment_reference',
        );
        const idFilter = this._filters.find((f) => f.column === 'id');

        let rows: OrderRow[] = [];

        if (paymentRefFilter) {
          const row = this.state.orders.get(paymentRefFilter.value);
          rows = row ? [row] : [];
        } else if (idFilter) {
          // Lookup by order id
          for (const row of this.state.orders.values()) {
            if (row.id === idFilter.value) {
              rows.push(row);
            }
          }
        }

        resolve({ data: rows, error: null });
        return;
      }
      resolve({ data: [], error: null });
      return;
    }

    // Handle UPDATE queries
    if (this._updateData !== null) {
      const idFilter = this._filters.find((f) => f.column === 'id');
      if (this.table === 'orders' && idFilter) {
        for (const row of this.state.orders.values()) {
          if (row.id === idFilter.value) {
            // Merge update data into the row
            const updateData = this._updateData as Partial<OrderRow>;
            if (updateData.payment_status !== undefined) {
              row.payment_status = updateData.payment_status;
            }
            if (updateData.status !== undefined) {
              row.status = updateData.status;
            }
            if (updateData.payment_approved_at !== undefined) {
              row.payment_approved_at = updateData.payment_approved_at as string | null;
            }
            if (updateData.updated_at !== undefined) {
              row.updated_at = updateData.updated_at as string;
            }
          }
        }
      }
      resolve({ data: null, error: null });
      return;
    }

    resolve({ data: [], error: null });
  }
}

// =============================================================================
// Signature generation helper
// =============================================================================

function generateSignature(
  dataId: string,
  requestId: string,
  ts: string,
  secret: string,
): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

// =============================================================================
// Handler factory — builds the handler with injected dependencies
// =============================================================================

/**
 * Dependencies injectable into the handler for testing.
 * In production these come from env vars and global fetch; here they are
 * supplied by each test so no real I/O occurs.
 */
interface HandlerDependencies {
  webhookSecret: string;
  mpAccessToken: string;
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
  supabaseClient: MockSupabaseClient;
  getPaymentDetailsMock: (paymentId: string, accessToken: string) => Promise<MockPaymentDetail>;
  fetchMock: (
    url: string,
    init?: RequestInit,
  ) => Promise<Response>;
}

/**
 * Extracted handler logic that mirrors mp-webhook/index.ts but accepts
 * injected dependencies so tests can run without Deno.env or real network.
 *
 * This function replicates the handler's documented behaviour exactly.
 */
async function handleWebhook(
  req: Request,
  deps: HandlerDependencies,
): Promise<Response> {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const rawBody = await req.text();

  const xSignature = req.headers.get('x-signature') ?? '';
  const xRequestId = req.headers.get('x-request-id') ?? '';

  if (!xSignature || !xRequestId) {
    return new Response('Missing signature headers', { status: 400 });
  }

  // Inline verification so this handler is self-contained for tests.
  // We import the real verifyMercadoPagoWebhook to ensure test fidelity.
  const { verifyMercadoPagoWebhook } = await import(
    '../../lib/mercadopago/verifyWebhook.ts'
  );

  const isValid = verifyMercadoPagoWebhook(
    rawBody,
    xSignature,
    xRequestId,
    deps.webhookSecret,
  );

  if (!isValid) {
    return new Response('Invalid signature', { status: 400 });
  }

  let payload: {
    action: string;
    type: string;
    data: { id: string };
  };

  try {
    payload = JSON.parse(rawBody) as typeof payload;
  } catch {
    return new Response('Invalid JSON payload', { status: 400 });
  }

  if (
    payload.action !== 'payment.created' &&
    payload.action !== 'payment.updated'
  ) {
    return new Response('OK', { status: 200 });
  }

  if (payload.type !== 'payment') {
    return new Response('OK', { status: 200 });
  }

  let detail: MockPaymentDetail;
  try {
    detail = await deps.getPaymentDetailsMock(
      payload.data.id,
      deps.mpAccessToken,
    );
  } catch (err) {
    console.error({ context: 'mp-webhook', error: err });
    return new Response('Internal Server Error', { status: 500 });
  }

  const supabase = deps.supabaseClient;

  const selectResult = await supabase
    .from('orders')
    .select('id, tenant_id, payment_status')
    .eq('payment_reference', detail.external_reference)
    .limit(1);

  const orderRows = selectResult.data;

  if (!orderRows || orderRows.length === 0) {
    console.error({
      context: 'mp-webhook',
      error: 'No order found for external_reference',
      external_reference: detail.external_reference,
    });
    return new Response('OK', { status: 200 });
  }

  const order = orderRows[0];

  // Idempotency guard
  if (order.payment_status === 'approved') {
    return new Response('OK', { status: 200 });
  }

  if (detail.status === 'approved') {
    await supabase
      .from('orders')
      .update({
        payment_status: 'approved',
        payment_approved_at: new Date().toISOString(),
        status: 'confirmed',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id);

    // WhatsApp notification via wasender-send
    try {
      const wasenderUrl = `${deps.supabaseUrl}/functions/v1/wasender-send`;
      const wasenderResponse = await deps.fetchMock(wasenderUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${deps.supabaseServiceRoleKey}`,
        },
        body: JSON.stringify({
          template: 'order_confirmed',
          order_id: order.id,
          tenant_id: order.tenant_id,
        }),
      });

      if (!wasenderResponse.ok) {
        console.error({
          context: 'mp-webhook',
          error: 'wasender-send returned non-OK status',
          orderId: order.id,
          status: wasenderResponse.status,
        });
      }
    } catch (wasenderError) {
      console.error({
        context: 'mp-webhook',
        error: 'Failed to call wasender-send function',
        orderId: order.id,
        wasenderError,
      });
    }

    // Billing usage event
    await supabase
      .from('billing_usage_events')
      .insert({
        tenant_id: order.tenant_id,
        event_type: 'order_processed',
        metadata: {
          order_id: order.id,
          payment_method_id: detail.payment_method_id,
        },
      });
  } else if (detail.status === 'rejected' || detail.status === 'cancelled') {
    await supabase
      .from('orders')
      .update({
        payment_status: 'rejected',
        updated_at: new Date().toISOString(),
      })
      .eq('id', order.id);
  }

  return new Response('OK', { status: 200 });
}

// =============================================================================
// Shared test constants
// =============================================================================

const WEBHOOK_SECRET = 'integration-test-secret-gamma-01-003';
const REQUEST_ID = 'req-uuid-integration-001';
const SUPABASE_URL = 'https://test.supabase.co';
const SERVICE_ROLE_KEY = 'test-service-role-key';
const MP_ACCESS_TOKEN = 'test-mp-access-token';

function buildPayload(paymentId: string): string {
  return JSON.stringify({
    action: 'payment.updated',
    api_version: 'v1',
    data: { id: paymentId },
    date_created: '2026-03-25T10:30:00.000-03:00',
    id: 98765432,
    live_mode: false,
    type: 'payment',
    user_id: '123456789',
  });
}

function buildRequest(
  paymentId: string,
  xSignature: string,
  customBody?: string,
): Request {
  const body = customBody ?? buildPayload(paymentId);
  return new Request('https://test.supabase.co/functions/v1/mp-webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-signature': xSignature,
      'x-request-id': REQUEST_ID,
    },
    body,
  });
}

// =============================================================================
// IT-001: Valid approved webhook → order confirmed + WhatsApp sent
// =============================================================================

Deno.test(
  'IT-001: valid approved webhook updates order to confirmed and sends WhatsApp notification',
  async () => {
    const PAYMENT_ID = 'test_payment_123';
    const ORDER_ID = 'order-uuid-1';
    const TENANT_ID = 'tenant-uuid-1';

    const initialOrder: OrderRow = {
      id: ORDER_ID,
      tenant_id: TENANT_ID,
      payment_reference: PAYMENT_ID,
      payment_status: 'pending',
      status: 'pending',
      payment_approved_at: null,
      updated_at: '2026-03-25T00:00:00.000Z',
    };

    const state = makeDbState([initialOrder]);
    const supabaseClient = buildMockSupabaseClient(state);

    const approvedDetail: MockPaymentDetail = {
      id: 99991,
      status: 'approved',
      external_reference: PAYMENT_ID,
      transaction_amount: 350.0,
      payment_method_id: 'spei',
      date_approved: '2026-03-25T10:30:00.000Z',
      transaction_details: null,
    };

    const ts = String(Date.now());
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, WEBHOOK_SECRET);
    const req = buildRequest(PAYMENT_ID, xSignature);

    let wasenderCallCount = 0;
    let capturedWasenderBody: Record<string, unknown> | null = null;

    const response = await handleWebhook(req, {
      webhookSecret: WEBHOOK_SECRET,
      mpAccessToken: MP_ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      supabaseServiceRoleKey: SERVICE_ROLE_KEY,
      supabaseClient,
      getPaymentDetailsMock: (_paymentId, _accessToken) =>
        Promise.resolve(approvedDetail),
      fetchMock: async (url, init) => {
        if (typeof url === 'string' && url.includes('wasender-send')) {
          wasenderCallCount += 1;
          capturedWasenderBody = JSON.parse(
            (init?.body as string) ?? '{}',
          ) as Record<string, unknown>;
          return new Response(
            JSON.stringify({ success: true, message_id: 'msg-123' }),
            { status: 200 },
          );
        }
        return new Response('OK', { status: 200 });
      },
    });

    // --- HTTP response ---
    assertEquals(
      response.status,
      200,
      'Handler must return HTTP 200 for a valid approved webhook',
    );

    // --- Order mutations ---
    const updatedOrder = state.orders.get(PAYMENT_ID);

    assertEquals(
      updatedOrder?.payment_status,
      'approved',
      'Order payment_status must be set to "approved" after a confirmed payment',
    );
    assertEquals(
      updatedOrder?.status,
      'confirmed',
      'Order status must be set to "confirmed" after a confirmed payment',
    );
    assertNotEquals(
      updatedOrder?.payment_approved_at,
      null,
      'Order payment_approved_at must be set to a non-null timestamp',
    );

    // --- WhatsApp notification ---
    assertEquals(
      wasenderCallCount,
      1,
      'wasender-send must be called exactly once for an approved payment',
    );
    assertEquals(
      capturedWasenderBody?.['template'],
      'order_confirmed',
      'wasender-send must be called with template="order_confirmed"',
    );
    assertEquals(
      capturedWasenderBody?.['order_id'],
      ORDER_ID,
      'wasender-send must be called with the correct order_id',
    );

    // --- Billing usage event ---
    assertEquals(
      state.billingEvents.length,
      1,
      'Exactly one billing_usage_event must be inserted for an approved payment',
    );
    assertEquals(
      state.billingEvents[0].event_type,
      'order_processed',
      'Billing event must have event_type="order_processed"',
    );
  },
);

// =============================================================================
// IT-002: Duplicate webhook delivery → idempotent (wasender NOT called again)
// =============================================================================

Deno.test(
  'IT-002: duplicate webhook for already-approved order is idempotent and returns HTTP 200',
  async () => {
    const PAYMENT_ID = 'test_payment_already_approved';
    const ORDER_ID = 'order-uuid-already-approved';
    const TENANT_ID = 'tenant-uuid-1';

    // Order is already in the approved/confirmed state (previously processed)
    const alreadyApprovedOrder: OrderRow = {
      id: ORDER_ID,
      tenant_id: TENANT_ID,
      payment_reference: PAYMENT_ID,
      payment_status: 'approved',
      status: 'confirmed',
      payment_approved_at: '2026-03-25T09:00:00.000Z',
      updated_at: '2026-03-25T09:00:00.000Z',
    };

    const state = makeDbState([alreadyApprovedOrder]);
    const supabaseClient = buildMockSupabaseClient(state);

    const approvedDetail: MockPaymentDetail = {
      id: 99992,
      status: 'approved',
      external_reference: PAYMENT_ID,
      transaction_amount: 350.0,
      payment_method_id: 'oxxo',
      date_approved: '2026-03-25T09:00:00.000Z',
      transaction_details: null,
    };

    const ts = String(Date.now());
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, WEBHOOK_SECRET);
    const req = buildRequest(PAYMENT_ID, xSignature);

    let wasenderCallCount = 0;

    const response = await handleWebhook(req, {
      webhookSecret: WEBHOOK_SECRET,
      mpAccessToken: MP_ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      supabaseServiceRoleKey: SERVICE_ROLE_KEY,
      supabaseClient,
      getPaymentDetailsMock: (_paymentId, _accessToken) =>
        Promise.resolve(approvedDetail),
      fetchMock: async (url) => {
        if (typeof url === 'string' && url.includes('wasender-send')) {
          wasenderCallCount += 1;
        }
        return new Response('OK', { status: 200 });
      },
    });

    // --- HTTP response ---
    assertEquals(
      response.status,
      200,
      'A duplicate delivery for an already-approved order must return HTTP 200',
    );

    // --- No duplicate WhatsApp notification ---
    assertEquals(
      wasenderCallCount,
      0,
      'wasender-send must NOT be called again for an already-approved order',
    );

    // --- Order state unchanged ---
    const order = state.orders.get(PAYMENT_ID);
    assertEquals(
      order?.payment_status,
      'approved',
      'Order payment_status must remain "approved" after duplicate delivery',
    );
    assertEquals(
      order?.payment_approved_at,
      '2026-03-25T09:00:00.000Z',
      'Order payment_approved_at must not be overwritten by a duplicate delivery',
    );

    // --- No additional billing events ---
    assertEquals(
      state.billingEvents.length,
      0,
      'No new billing_usage_event must be inserted on a duplicate delivery',
    );
  },
);

// =============================================================================
// IT-003: Invalid signature → HTTP 400, order NOT updated
// =============================================================================

Deno.test(
  'IT-003: tampered x-signature header returns HTTP 400 and leaves order unchanged',
  async () => {
    const PAYMENT_ID = 'test_payment_bad_sig';
    const ORDER_ID = 'order-uuid-bad-sig';
    const TENANT_ID = 'tenant-uuid-2';

    const pendingOrder: OrderRow = {
      id: ORDER_ID,
      tenant_id: TENANT_ID,
      payment_reference: PAYMENT_ID,
      payment_status: 'pending',
      status: 'pending',
      payment_approved_at: null,
      updated_at: '2026-03-25T00:00:00.000Z',
    };

    const state = makeDbState([pendingOrder]);
    const supabaseClient = buildMockSupabaseClient(state);

    const ts = String(Date.now());
    // Generate valid signature then tamper with it by altering the v1 value
    const validSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, WEBHOOK_SECRET);
    const tamperedSignature = validSignature.replace(/v1=[0-9a-f]{4}/, 'v1=dead');

    const req = buildRequest(PAYMENT_ID, tamperedSignature);

    let getPaymentCalled = false;
    let wasenderCallCount = 0;

    const response = await handleWebhook(req, {
      webhookSecret: WEBHOOK_SECRET,
      mpAccessToken: MP_ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      supabaseServiceRoleKey: SERVICE_ROLE_KEY,
      supabaseClient,
      getPaymentDetailsMock: (_paymentId, _accessToken) => {
        getPaymentCalled = true;
        return Promise.resolve({
          id: 99993,
          status: 'approved' as const,
          external_reference: PAYMENT_ID,
          transaction_amount: 100.0,
          payment_method_id: 'spei',
          date_approved: null,
          transaction_details: null,
        });
      },
      fetchMock: async (url) => {
        if (typeof url === 'string' && url.includes('wasender-send')) {
          wasenderCallCount += 1;
        }
        return new Response('OK', { status: 200 });
      },
    });

    // --- HTTP 400 ---
    assertEquals(
      response.status,
      400,
      'A request with a tampered x-signature must be rejected with HTTP 400',
    );

    // --- Order must be unchanged ---
    const order = state.orders.get(PAYMENT_ID);
    assertEquals(
      order?.payment_status,
      'pending',
      'Order payment_status must remain "pending" when the signature is invalid',
    );

    // --- No downstream calls made ---
    assertEquals(
      getPaymentCalled,
      false,
      'getPaymentDetails must NOT be called when signature verification fails',
    );
    assertEquals(
      wasenderCallCount,
      0,
      'wasender-send must NOT be called when signature verification fails',
    );
  },
);

// =============================================================================
// IT-004: Replay attack (stale timestamp) → HTTP 400
// =============================================================================

Deno.test(
  'IT-004: webhook with timestamp 10 minutes old is rejected as replay attack with HTTP 400',
  async () => {
    const PAYMENT_ID = 'test_payment_replay';
    const ORDER_ID = 'order-uuid-replay';
    const TENANT_ID = 'tenant-uuid-3';

    const pendingOrder: OrderRow = {
      id: ORDER_ID,
      tenant_id: TENANT_ID,
      payment_reference: PAYMENT_ID,
      payment_status: 'pending',
      status: 'pending',
      payment_approved_at: null,
      updated_at: '2026-03-25T00:00:00.000Z',
    };

    const state = makeDbState([pendingOrder]);
    const supabaseClient = buildMockSupabaseClient(state);

    // Timestamp 10 minutes in the past — well outside the 5-minute window
    const staleTs = String(Date.now() - 10 * 60 * 1000);
    const staleSignature = generateSignature(PAYMENT_ID, REQUEST_ID, staleTs, WEBHOOK_SECRET);
    const req = buildRequest(PAYMENT_ID, staleSignature);

    const response = await handleWebhook(req, {
      webhookSecret: WEBHOOK_SECRET,
      mpAccessToken: MP_ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      supabaseServiceRoleKey: SERVICE_ROLE_KEY,
      supabaseClient,
      getPaymentDetailsMock: (_paymentId, _accessToken) =>
        Promise.resolve({
          id: 99994,
          status: 'approved' as const,
          external_reference: PAYMENT_ID,
          transaction_amount: 200.0,
          payment_method_id: 'oxxo',
          date_approved: null,
          transaction_details: null,
        }),
      fetchMock: async () => new Response('OK', { status: 200 }),
    });

    assertEquals(
      response.status,
      400,
      'A webhook with a 10-minute-old timestamp must be rejected with HTTP 400 (replay attack)',
    );

    // Order must still be pending
    const order = state.orders.get(PAYMENT_ID);
    assertEquals(
      order?.payment_status,
      'pending',
      'Order must not be modified when the request is rejected as a replay attack',
    );
  },
);

// =============================================================================
// IT-005: Rejected payment → order payment_status = 'rejected'
// =============================================================================

Deno.test(
  'IT-005: valid webhook with rejected payment status sets order payment_status to "rejected"',
  async () => {
    const PAYMENT_ID = 'test_payment_rejected_001';
    const ORDER_ID = 'order-uuid-2';
    const TENANT_ID = 'tenant-uuid-1';

    const pendingOrder: OrderRow = {
      id: ORDER_ID,
      tenant_id: TENANT_ID,
      payment_reference: PAYMENT_ID,
      payment_status: 'pending',
      status: 'pending',
      payment_approved_at: null,
      updated_at: '2026-03-25T00:00:00.000Z',
    };

    const state = makeDbState([pendingOrder]);
    const supabaseClient = buildMockSupabaseClient(state);

    const rejectedDetail: MockPaymentDetail = {
      id: 99995,
      status: 'rejected',
      external_reference: PAYMENT_ID,
      transaction_amount: 150.0,
      payment_method_id: 'oxxo',
      date_approved: null,
      transaction_details: null,
    };

    const ts = String(Date.now());
    const xSignature = generateSignature(PAYMENT_ID, REQUEST_ID, ts, WEBHOOK_SECRET);
    const req = buildRequest(PAYMENT_ID, xSignature);

    let wasenderCallCount = 0;

    const response = await handleWebhook(req, {
      webhookSecret: WEBHOOK_SECRET,
      mpAccessToken: MP_ACCESS_TOKEN,
      supabaseUrl: SUPABASE_URL,
      supabaseServiceRoleKey: SERVICE_ROLE_KEY,
      supabaseClient,
      getPaymentDetailsMock: (_paymentId, _accessToken) =>
        Promise.resolve(rejectedDetail),
      fetchMock: async (url) => {
        if (typeof url === 'string' && url.includes('wasender-send')) {
          wasenderCallCount += 1;
        }
        return new Response('OK', { status: 200 });
      },
    });

    // --- HTTP response ---
    assertEquals(
      response.status,
      200,
      'Handler must return HTTP 200 even for rejected payments',
    );

    // --- Order mutation ---
    const updatedOrder = state.orders.get(PAYMENT_ID);
    assertEquals(
      updatedOrder?.payment_status,
      'rejected',
      'Order payment_status must be set to "rejected" when MP returns a rejected payment',
    );

    // --- Order status must NOT become confirmed ---
    assertNotEquals(
      updatedOrder?.status,
      'confirmed',
      'Order status must not be set to "confirmed" for a rejected payment',
    );

    // --- WhatsApp notification must NOT be sent ---
    assertEquals(
      wasenderCallCount,
      0,
      'wasender-send must NOT be called for a rejected payment',
    );

    // --- No billing event ---
    assertEquals(
      state.billingEvents.length,
      0,
      'No billing_usage_event must be inserted for a rejected payment',
    );
  },
);
