/**
 * mp-webhook — Mercado Pago Payment Webhook Handler
 * Supabase Edge Function · Deno Runtime
 *
 * Receives asynchronous payment lifecycle notifications from Mercado Pago for
 * SPEI (bank transfer) and OXXO cash payments, which are not confirmed at
 * checkout time. This function is the single mechanism that detects confirmed
 * payments and triggers the kitchen notification flow.
 *
 * Endpoint: POST /functions/v1/mp-webhook
 * Auth:     Public — no Supabase JWT required (Mercado Pago calls this endpoint)
 * Security: HMAC-SHA256 signature verification on every request
 *
 * Flow:
 *  1. Read raw body text (before JSON.parse to preserve signing bytes)
 *  2. Verify x-signature HMAC — reject with 400 on failure
 *  3. Parse JSON payload, skip non-payment actions
 *  4. Fetch authoritative payment detail from Mercado Pago REST API
 *  5. Look up the matching order by external_reference (our order UUID)
 *  6. Idempotency guard — skip already-approved orders
 *  7. On `approved`: update order, trigger WhatsApp notification, log billing
 *  8. On `rejected`/`cancelled`: mark order payment as rejected
 *  9. Return 200 OK (Mercado Pago retries on non-2xx, so we always ack quickly)
 */

import { serve } from 'https://deno.land/std@0.208.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyMercadoPagoWebhook } from '../../lib/mercadopago/verifyWebhook.ts';
import { getPaymentDetails } from '../../lib/mercadopago/getPaymentDetails.ts';
import type { MercadoPagoWebhookPayload } from '../../lib/mercadopago/types.ts';

// =============================================================================
// Environment variables — all required; missing values fail fast at startup
// =============================================================================

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// =============================================================================
// Order row shape (subset used in this function)
// =============================================================================

interface OrderRow {
  id: string;
  tenant_id: string;
  payment_status: string;
}

// =============================================================================
// Main handler
// =============================================================================

serve(async (req: Request): Promise<Response> => {
  try {
    // -------------------------------------------------------------------------
    // 0. Only accept POST requests
    // -------------------------------------------------------------------------
    if (req.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    // -------------------------------------------------------------------------
    // 1. Read raw body BEFORE any JSON parsing
    //    The HMAC is computed over the exact bytes received; parsing first
    //    would risk whitespace / key-order normalisation breaking verification.
    // -------------------------------------------------------------------------
    const rawBody = await req.text();

    // -------------------------------------------------------------------------
    // 2. Extract signature headers
    // -------------------------------------------------------------------------
    const xSignature = req.headers.get('x-signature') ?? '';
    const xRequestId = req.headers.get('x-request-id') ?? '';

    if (!xSignature || !xRequestId) {
      console.error({
        context: 'mp-webhook',
        error: 'Missing x-signature or x-request-id headers',
        xSignature: xSignature ? '[present]' : '[missing]',
        xRequestId: xRequestId ? '[present]' : '[missing]',
      });
      return new Response('Missing signature headers', { status: 400 });
    }

    // -------------------------------------------------------------------------
    // 3. Verify HMAC-SHA256 webhook signature
    //    Rejects tampered payloads and replay attacks (timestamp > 5 min)
    // -------------------------------------------------------------------------
    const WEBHOOK_SECRET = requireEnv('MP_WEBHOOK_SECRET');

    const isValid = verifyMercadoPagoWebhook(
      rawBody,
      xSignature,
      xRequestId,
      WEBHOOK_SECRET,
    );

    if (!isValid) {
      console.error({
        context: 'mp-webhook',
        error: 'Webhook signature verification failed',
        xRequestId,
      });
      return new Response('Invalid signature', { status: 400 });
    }

    // -------------------------------------------------------------------------
    // 4. Parse JSON payload
    // -------------------------------------------------------------------------
    let payload: MercadoPagoWebhookPayload;
    try {
      payload = JSON.parse(rawBody) as MercadoPagoWebhookPayload;
    } catch (parseError) {
      console.error({
        context: 'mp-webhook',
        error: 'Failed to parse JSON payload',
        parseError,
      });
      return new Response('Invalid JSON payload', { status: 400 });
    }

    // -------------------------------------------------------------------------
    // 5. Filter — only process payment.created and payment.updated events
    // -------------------------------------------------------------------------
    if (
      payload.action !== 'payment.created' &&
      payload.action !== 'payment.updated'
    ) {
      // Acknowledge other event types silently; we do not need them.
      return new Response('OK', { status: 200 });
    }

    if (payload.type !== 'payment') {
      return new Response('OK', { status: 200 });
    }

    // -------------------------------------------------------------------------
    // 6. Fetch authoritative payment detail from Mercado Pago
    // -------------------------------------------------------------------------
    const MP_ACCESS_TOKEN = requireEnv('MP_ACCESS_TOKEN');
    const detail = await getPaymentDetails(payload.data.id, MP_ACCESS_TOKEN);

    // -------------------------------------------------------------------------
    // 7. Initialise Supabase client (service role — bypasses RLS for webhook)
    // -------------------------------------------------------------------------
    const SUPABASE_URL = requireEnv('SUPABASE_URL');
    const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    // -------------------------------------------------------------------------
    // 8. Look up the order by external_reference (= our order UUID).
    //
    //    Two lookup strategies are attempted in sequence:
    //
    //    Strategy A — by orders.id (UUID):
    //      Used by Checkout Pro (card) payments where `external_reference` in
    //      the MP payment is the order UUID stored directly as orders.id.
    //
    //    Strategy B — by orders.payment_reference:
    //      Used by SPEI and OXXO payments where `external_reference` matches
    //      the stored payment_reference value (CLABE / OXXO reference).
    //
    //    Attempting Strategy A first is safe because UUIDs are globally unique
    //    and the orders.id column has a primary key index.
    // -------------------------------------------------------------------------

    // Strategy A: look up by orders.id (Checkout Pro / card payments)
    let orderRows: OrderRow[] | null = null;

    const { data: orderRowsById, error: selectByIdError } = await supabase
      .from('orders')
      .select('id, tenant_id, payment_status')
      .eq('id', detail.external_reference)
      .limit(1);

    if (selectByIdError) {
      console.error({
        context: 'mp-webhook',
        error: 'Failed to query order by id',
        external_reference: detail.external_reference,
        supabaseError: selectByIdError,
      });
      return new Response('Database error', { status: 500 });
    }

    if (orderRowsById && orderRowsById.length > 0) {
      orderRows = orderRowsById as OrderRow[];
    }

    // Strategy B: look up by orders.payment_reference (SPEI / OXXO payments)
    if (!orderRows || orderRows.length === 0) {
      const { data: orderRowsByRef, error: selectByRefError } = await supabase
        .from('orders')
        .select('id, tenant_id, payment_status')
        .eq('payment_reference', detail.external_reference)
        .limit(1);

      if (selectByRefError) {
        console.error({
          context: 'mp-webhook',
          error: 'Failed to query order by payment_reference',
          external_reference: detail.external_reference,
          supabaseError: selectByRefError,
        });
        return new Response('Database error', { status: 500 });
      }

      if (orderRowsByRef && orderRowsByRef.length > 0) {
        orderRows = orderRowsByRef as OrderRow[];
      }
    }

    if (!orderRows || orderRows.length === 0) {
      // No matching order — log and return 200 so Mercado Pago does not retry.
      // This can happen for test/sandbox payments that don't correspond to
      // an order in our system.
      console.error({
        context: 'mp-webhook',
        error: 'No order found for external_reference',
        external_reference: detail.external_reference,
        payment_id: detail.id,
      });
      return new Response('OK', { status: 200 });
    }

    const order = orderRows[0] as OrderRow;

    // -------------------------------------------------------------------------
    // 9. Idempotency guard — skip already-approved orders
    //    Mercado Pago may deliver the same webhook multiple times. If the order
    //    is already in `approved` state we ack without re-processing to prevent
    //    duplicate WhatsApp messages and double billing events.
    // -------------------------------------------------------------------------
    if (order.payment_status === 'approved') {
      return new Response('OK', { status: 200 });
    }

    // -------------------------------------------------------------------------
    // 10. Process by payment status
    // -------------------------------------------------------------------------

    if (detail.status === 'approved') {
      // -----------------------------------------------------------------------
      // 10a. Approved — update order, notify kitchen, log billing event
      // -----------------------------------------------------------------------

      // Update order status in a single atomic statement
      const { error: updateError } = await supabase
        .from('orders')
        .update({
          payment_status: 'approved',
          payment_approved_at: new Date().toISOString(),
          status: 'confirmed',
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);

      if (updateError) {
        console.error({
          context: 'mp-webhook',
          error: 'Failed to update order to approved/confirmed',
          orderId: order.id,
          supabaseError: updateError,
        });
        return new Response('Database error', { status: 500 });
      }

      // -----------------------------------------------------------------------
      // Trigger WhatsApp kitchen notification via the wasender-send function.
      // We fire-and-forget with a best-effort approach: a failure here should
      // NOT cause a 500 that makes Mercado Pago retry (which would risk
      // duplicate processing). We log the error and continue.
      // -----------------------------------------------------------------------
      try {
        const wasenderUrl = `${SUPABASE_URL}/functions/v1/wasender-send`;
        const wasenderResponse = await fetch(wasenderUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // Use the service-role key as the internal auth token
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            template: 'order_confirmed',
            order_id: order.id,
            tenant_id: order.tenant_id,
          }),
        });

        if (!wasenderResponse.ok) {
          const wasenderBody = await wasenderResponse.text();
          console.error({
            context: 'mp-webhook',
            error: 'wasender-send returned non-OK status',
            orderId: order.id,
            status: wasenderResponse.status,
            responseBody: wasenderBody,
          });
        }
      } catch (wasenderError) {
        console.error({
          context: 'mp-webhook',
          error: 'Failed to call wasender-send function',
          orderId: order.id,
          wasenderError,
        });
        // Intentionally not rethrowing — WhatsApp failure must not block billing
      }

      // -----------------------------------------------------------------------
      // Log billing usage event for this processed order
      // -----------------------------------------------------------------------
      const { error: billingError } = await supabase
        .from('billing_usage_events')
        .insert({
          tenant_id: order.tenant_id,
          event_type: 'order_processed',
          metadata: {
            order_id: order.id,
            payment_method_id: detail.payment_method_id,
          },
        });

      if (billingError) {
        // Non-fatal — the order is confirmed; billing reconciliation can happen
        // offline. Log prominently but do not return 500 (would cause retries).
        console.error({
          context: 'mp-webhook',
          error: 'Failed to insert billing_usage_event',
          orderId: order.id,
          tenantId: order.tenant_id,
          supabaseError: billingError,
        });
      }
    } else if (detail.status === 'rejected' || detail.status === 'cancelled') {
      // -----------------------------------------------------------------------
      // 10b. Rejected or cancelled — mark payment as rejected
      // -----------------------------------------------------------------------
      const { error: rejectError } = await supabase
        .from('orders')
        .update({
          payment_status: 'rejected',
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id);

      if (rejectError) {
        console.error({
          context: 'mp-webhook',
          error: 'Failed to update order to rejected',
          orderId: order.id,
          paymentStatus: detail.status,
          supabaseError: rejectError,
        });
        return new Response('Database error', { status: 500 });
      }
    }
    // For `pending` and `expired` statuses we take no action; the order
    // retains its current payment_status until a subsequent webhook arrives.

    return new Response('OK', { status: 200 });
  } catch (error) {
    console.error({
      context: 'mp-webhook',
      error,
    });
    return new Response('Internal Server Error', { status: 500 });
  }
});
