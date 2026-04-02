/**
 * mp-checkout-pro — Mercado Pago Checkout Pro Preference Creator
 * Supabase Edge Function · Deno Runtime
 *
 * Internal endpoint called exclusively by `create-order` to create a
 * Mercado Pago Checkout Pro preference for card payments. The returned
 * `init_point` URL is forwarded to the customer so they can complete
 * payment on the Mercado Pago hosted checkout page.
 *
 * Endpoint: POST /functions/v1/mp-checkout-pro
 * Auth:     SERVICE_ROLE_KEY bearer token (internal — not publicly accessible)
 *
 * Flow:
 *  1. Authenticate caller via SERVICE_ROLE_KEY header
 *  2. Parse + validate request body with Zod
 *  3. Build CheckoutProRequest with back_urls from APP_DOMAIN env var
 *  4. Call createCheckoutPro() to obtain init_point + preference_id
 *  5. UPDATE orders SET payment_reference = preference_id WHERE id = order_id
 *  6. Return { init_point, preference_id }
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createCheckoutPro } from '../../../lib/mercadopago/createCheckoutPro.ts';
import type { CheckoutProRequest } from '../../../lib/mercadopago/types.ts';

// =============================================================================
// Environment helpers
// =============================================================================

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// =============================================================================
// Request schema
// =============================================================================

const CheckoutProFunctionRequestSchema = z.object({
  order_id: z.string().uuid(),
  tenant_id: z.string().uuid(),
  customer_email: z.string().email(),
  customer_name: z.string().min(1).max(200),
  /**
   * Human-readable single-line items summary used as the preference title.
   * Example: "2x Tacos al Pastor\n1x Agua de Jamaica"
   */
  items_summary: z.string().min(1),
  /** Order total in MXN — used as the single line-item unit_price. */
  total_mxn: z.number().positive(),
});

type CheckoutProFunctionRequest = z.infer<typeof CheckoutProFunctionRequestSchema>;

// =============================================================================
// Helper — JSON response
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

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    // -------------------------------------------------------------------------
    // 0. Only accept POST requests
    // -------------------------------------------------------------------------
    if (req.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    // -------------------------------------------------------------------------
    // 1. Authenticate — require SERVICE_ROLE_KEY as bearer token.
    //    This function is internal and must never be called directly by clients.
    // -------------------------------------------------------------------------
    const SUPABASE_SERVICE_ROLE_KEY = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const authHeader = req.headers.get('Authorization') ?? '';
    const token = authHeader.startsWith('Bearer ')
      ? authHeader.slice('Bearer '.length)
      : '';

    if (token !== SUPABASE_SERVICE_ROLE_KEY) {
      return new Response('Unauthorized', { status: 401 });
    }

    // -------------------------------------------------------------------------
    // 2. Parse + validate request body
    // -------------------------------------------------------------------------
    let body: CheckoutProFunctionRequest;
    try {
      const raw: unknown = await req.json();
      const result = CheckoutProFunctionRequestSchema.safeParse(raw);
      if (!result.success) {
        const firstIssue = result.error.issues[0];
        const fieldPath =
          firstIssue.path.length > 0 ? firstIssue.path.join('.') + ': ' : '';
        return jsonResponse(
          { error: `${fieldPath}${firstIssue.message}` },
          400,
        );
      }
      body = result.data;
    } catch (parseError) {
      console.error({
        context: 'mp-checkout-pro:parseBody',
        error: parseError,
      });
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    // -------------------------------------------------------------------------
    // 3. Build CheckoutProRequest
    //    back_urls use APP_DOMAIN; notification_url points to mp-webhook.
    // -------------------------------------------------------------------------
    const APP_DOMAIN = requireEnv('APP_DOMAIN');
    const SUPABASE_URL = requireEnv('SUPABASE_URL');
    const MP_ACCESS_TOKEN = requireEnv('MERCADOPAGO_ACCESS_TOKEN');

    const checkoutProRequest: CheckoutProRequest = {
      order_id: body.order_id,
      tenant_id: body.tenant_id,
      items: [
        {
          title: body.items_summary.slice(0, 256), // MP title max length
          quantity: 1,
          unit_price: body.total_mxn,
          currency_id: 'MXN',
        },
      ],
      payer: {
        email: body.customer_email,
        name: body.customer_name,
      },
      back_urls: {
        success: `${APP_DOMAIN}/pedido/${body.order_id}/confirmado`,
        failure: `${APP_DOMAIN}/pedido/${body.order_id}/fallido`,
        pending: `${APP_DOMAIN}/pedido/${body.order_id}/pendiente`,
      },
      notification_url: `${SUPABASE_URL}/functions/v1/mp-webhook`,
    };

    // -------------------------------------------------------------------------
    // 4. Create the preference with Mercado Pago
    // -------------------------------------------------------------------------
    let initPoint: string;
    let preferenceId: string;

    try {
      const result = await createCheckoutPro({
        ...checkoutProRequest,
        accessToken: MP_ACCESS_TOKEN,
      });
      initPoint = result.init_point;
      preferenceId = result.preference_id;
    } catch (mpError) {
      console.error({
        context: 'mp-checkout-pro:createCheckoutPro',
        orderId: body.order_id,
        error: mpError,
      });
      return jsonResponse(
        {
          error: `Failed to create Checkout Pro preference: ${
            mpError instanceof Error ? mpError.message : String(mpError)
          }`,
        },
        502,
      );
    }

    // -------------------------------------------------------------------------
    // 5. Persist preference_id as payment_reference on the order
    // -------------------------------------------------------------------------
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
        detectSessionInUrl: false,
      },
    });

    const { error: updateError } = await supabase
      .from('orders')
      .update({
        payment_reference: preferenceId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', body.order_id);

    if (updateError) {
      // Non-fatal: the preference exists in MP; we can recover via webhook.
      // Log prominently but still return the init_point to the caller.
      console.error({
        context: 'mp-checkout-pro:updateOrder',
        orderId: body.order_id,
        preferenceId,
        supabaseError: updateError,
      });
    }

    // -------------------------------------------------------------------------
    // 6. Return init_point + preference_id
    // -------------------------------------------------------------------------
    return jsonResponse({ init_point: initPoint, preference_id: preferenceId }, 200);
  } catch (error) {
    console.error({ context: 'mp-checkout-pro:unhandled', error });
    return new Response('Internal Server Error', { status: 500 });
  }
});
