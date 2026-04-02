/**
 * wasender-send — Supabase Edge Function
 *
 * POST /functions/v1/wasender-send
 *
 * Single dispatch point for every outbound WhatsApp message sent by
 * Project Tapatío Cloud. Validates the request, sends the message via the
 * Wasender API, records a billing event, and (for `order_received`) stamps
 * the order row with the send timestamp.
 *
 * Auth: internal callers must supply
 *   `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`
 *
 * Request body: JSON matching `SendWhatsAppRequest` (see src/lib/wasender/types.ts)
 *
 * Responses:
 *   200 { success: true, message_id }     — message dispatched
 *   401 { error: "Unauthorized" }         — missing or invalid auth header
 *   422 { error: <ZodFlattenedError> }    — schema validation failure
 *   500 { error: "Internal server error" } — unexpected runtime error
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7';
import { sendMessage } from '../../../lib/wasender/client.ts';
import type { SendWhatsAppRequest } from '../../../lib/wasender/types.ts';

// =============================================================================
// Zod schema — mirrors SendWhatsAppRequest (with tenant_id + optional order_id)
// =============================================================================

const SendWhatsAppRequestSchema = z.object({
  template: z.enum([
    'order_received',
    'payment_pending_spei',
    'payment_pending_oxxo',
    'order_confirmed',
    'order_ready',
    'payment_rejected',
  ]),
  to: z.string().regex(/^\+\d{10,15}$/, {
    message: 'Phone number must be in E.164 format, e.g. +521XXXXXXXXXX',
  }),
  sessionApiKey: z.string().min(1, { message: 'sessionApiKey must not be empty' }),
  variables: z.record(z.string()),
  tenant_id: z.string().uuid({ message: 'tenant_id must be a valid UUID' }),
  order_id: z.string().uuid({ message: 'order_id must be a valid UUID' }).optional(),
});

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
// Supabase admin client (service role — bypasses RLS for billing inserts)
// =============================================================================

function createAdminClient() {
  return createClient(requireEnv('SUPABASE_URL'), requireEnv('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}

// =============================================================================
// Post-send side-effects
// =============================================================================

/**
 * Inserts a `whatsapp_sent` billing usage event for the tenant.
 * Logs a structured error on failure but does NOT throw — a billing write
 * failure must not cause the function to return an error to the caller
 * after a successful message dispatch.
 */
async function insertBillingEvent(
  supabase: ReturnType<typeof createAdminClient>,
  payload: SendWhatsAppRequest,
  messageId: string | undefined,
): Promise<void> {
  try {
    const { error } = await supabase.from('billing_usage_events').insert({
      tenant_id: payload.tenant_id,
      event_type: 'whatsapp_sent',
      order_id: payload.order_id ?? null,
      metadata: {
        template: payload.template,
        to: payload.to,
        message_id: messageId ?? null,
      },
    });

    if (error) {
      console.error({
        context: 'insertBillingEvent',
        tenant_id: payload.tenant_id,
        order_id: payload.order_id,
        error,
      });
    }
  } catch (error) {
    console.error({
      context: 'insertBillingEvent',
      tenant_id: payload.tenant_id,
      order_id: payload.order_id,
      error,
    });
  }
}

/**
 * Stamps `orders.whatsapp_sent_at` to NOW() for the given order.
 * Only called when `template === 'order_received'` and `order_id` is present.
 * Logs a structured error on failure but does NOT throw.
 */
async function stampOrderWhatsappSentAt(
  supabase: ReturnType<typeof createAdminClient>,
  orderId: string,
): Promise<void> {
  try {
    const { error } = await supabase
      .from('orders')
      .update({ whatsapp_sent_at: new Date().toISOString() })
      .eq('id', orderId);

    if (error) {
      console.error({
        context: 'stampOrderWhatsappSentAt',
        order_id: orderId,
        error,
      });
    }
  } catch (error) {
    console.error({
      context: 'stampOrderWhatsappSentAt',
      order_id: orderId,
      error,
    });
  }
}

// =============================================================================
// Handler
// =============================================================================

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    // ------------------------------------------------------------------
    // 1. Verify internal caller via service-role key in Authorization header
    // ------------------------------------------------------------------
    const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const authHeader = req.headers.get('Authorization');
    const expectedBearer = `Bearer ${serviceRoleKey}`;

    if (!authHeader || authHeader !== expectedBearer) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // ------------------------------------------------------------------
    // 2. Parse request body
    // ------------------------------------------------------------------
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Request body must be valid JSON' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // ------------------------------------------------------------------
    // 3. Validate with Zod
    // ------------------------------------------------------------------
    const parseResult = SendWhatsAppRequestSchema.safeParse(rawBody);
    if (!parseResult.success) {
      return new Response(
        JSON.stringify({ error: parseResult.error.flatten() }),
        {
          status: 422,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    const validatedPayload: SendWhatsAppRequest = parseResult.data;

    // ------------------------------------------------------------------
    // 4. Dispatch message via Wasender
    // ------------------------------------------------------------------
    const apiResponse = await sendMessage(validatedPayload);

    // ------------------------------------------------------------------
    // 5. Side-effects (fire-and-forget — errors logged, not propagated)
    // ------------------------------------------------------------------
    const supabase = createAdminClient();

    await Promise.all([
      insertBillingEvent(supabase, validatedPayload, apiResponse.message_id),

      validatedPayload.template === 'order_received' && validatedPayload.order_id
        ? stampOrderWhatsappSentAt(supabase, validatedPayload.order_id)
        : Promise.resolve(),
    ]);

    // ------------------------------------------------------------------
    // 6. Return success
    // ------------------------------------------------------------------
    return new Response(
      JSON.stringify({ success: true, message_id: apiResponse.message_id ?? null }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      },
    );
  } catch (error) {
    console.error({ context: 'wasender-send', error });

    return new Response(JSON.stringify({ error: 'Internal server error' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
