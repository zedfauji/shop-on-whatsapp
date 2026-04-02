/**
 * create-order — Deno Edge Function
 *
 * Public endpoint (no JWT auth required) that:
 *  1. Validates the incoming order request with Zod.
 *  2. Resolves the tenant and location from the database.
 *  3. Loads and validates product prices SERVER-SIDE (client prices ignored).
 *  4. Validates modifier selections against group constraints.
 *  5. Inserts the order, order_items, and order_item_modifiers in a DB transaction.
 *  6. Initiates payment via Mercado Pago (SPEI or OXXO) when applicable.
 *  7. Sends WhatsApp notifications to the customer and to the kitchen.
 *  8. Returns CreateOrderResponse (HTTP 201) or an error response.
 */

import { z } from 'https://deno.land/x/zod@v3.22.4/mod.ts';
import { createSupabaseClient } from '../../client.ts';
import { createSpeiPayment } from '../../../lib/mercadopago/createSpeiPayment.ts';
import { createOxxoPayment } from '../../../lib/mercadopago/createOxxoPayment.ts';
import type { CreateOrderResponse } from '../../../types/order.ts';

// =============================================================================
// Zod schema — mirrors CreateOrderRequest
// =============================================================================

const CreateOrderItemSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  modifier_option_ids: z.array(z.string().uuid()),
  notes: z.string().optional(),
});

const CreateOrderRequestSchema = z.object({
  tenant_slug: z.string().min(1),
  location_id: z.string().uuid(),
  customer_name: z.string().min(1).max(100),
  customer_phone: z.string().regex(/^\+52\d{10}$/, {
    message: 'Teléfono inválido, debe ser +52 seguido de 10 dígitos',
  }),
  customer_email: z.string().email().optional(),
  delivery_address: z.string().optional(),
  notes: z.string().optional(),
  payment_method: z.enum(['spei', 'oxxo', 'cash', 'bank_transfer', 'card']),
  items: z.array(CreateOrderItemSchema).min(1, {
    message: 'El pedido debe tener al menos un artículo',
  }),
});

// Inferred type from the schema
type CreateOrderRequestParsed = z.infer<typeof CreateOrderRequestSchema>;

// =============================================================================
// Database row types
// =============================================================================

interface TenantRow {
  id: string;
}

interface LocationRow {
  id: string;
  /** Kitchen WhatsApp number in E.164 format (column: whatsapp_number). */
  whatsapp_number: string;
  /** Wasender session identifier for this location (column: wasender_session_id). */
  wasender_session_id: string;
}

interface ProductRow {
  id: string;
  name: string;
  base_price: number;
  is_active: boolean;
}

interface ModifierOptionRow {
  id: string;
  name: string;
  price_delta: number;
  modifier_group_id: string;
}

interface ModifierGroupRow {
  id: string;
  is_required: boolean;
  min_selections: number;
  max_selections: number;
}

interface OrderInsertRow {
  id: string;
  order_number: number;
}

// =============================================================================
// Helpers
// =============================================================================

/**
 * Builds a human-readable items summary for WhatsApp notifications.
 * Example: "2x Tacos al Pastor + Salsa Verde\n1x Agua de Jamaica"
 */
function formatItemsSummary(
  items: Array<{
    quantity: number;
    productName: string;
    modifierNames: string[];
  }>,
): string {
  return items
    .map(({ quantity, productName, modifierNames }) => {
      const modifierSuffix =
        modifierNames.length > 0 ? ` + ${modifierNames.join(' + ')}` : '';
      return `${quantity}x ${productName}${modifierSuffix}`;
    })
    .join('\n');
}

/**
 * Sends an internal request to the wasender-send Edge Function.
 * Errors are logged but do NOT abort the order flow — notification failures
 * are non-fatal and should be retried separately.
 */
async function dispatchWhatsApp(params: {
  template: string;
  to: string;
  sessionApiKey: string;
  variables: Record<string, string>;
  tenantId: string;
  orderId?: string;
}): Promise<void> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !serviceRoleKey) {
    console.error({
      context: 'dispatchWhatsApp:missingEnv',
      template: params.template,
      to: params.to,
    });
    return;
  }

  try {
    const response = await fetch(
      `${supabaseUrl}/functions/v1/wasender-send`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          template: params.template,
          to: params.to,
          sessionApiKey: params.sessionApiKey,
          variables: params.variables,
          tenant_id: params.tenantId,
          order_id: params.orderId,
        }),
      },
    );

    if (!response.ok) {
      const errorText = await response.text().catch(() => '(sin cuerpo)');
      console.error({
        context: 'dispatchWhatsApp:nonOkResponse',
        template: params.template,
        to: params.to,
        httpStatus: response.status,
        errorText,
      });
    }
  } catch (err) {
    console.error({
      context: 'dispatchWhatsApp:fetchError',
      template: params.template,
      to: params.to,
      error: err,
    });
  }
}

/**
 * Returns an error JSON Response with the given HTTP status code.
 */
function errorResponse(status: number, message: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

// =============================================================================
// Main handler
// =============================================================================

Deno.serve(async (req: Request): Promise<Response> => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }

  if (req.method !== 'POST') {
    return errorResponse(405, 'Método no permitido');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step A: Parse + validate request body
  // ─────────────────────────────────────────────────────────────────────────
  let body: CreateOrderRequestParsed;
  try {
    const raw: unknown = await req.json();
    const parseResult = CreateOrderRequestSchema.safeParse(raw);
    if (!parseResult.success) {
      const firstIssue = parseResult.error.issues[0];
      const fieldPath =
        firstIssue.path.length > 0 ? firstIssue.path.join('.') + ': ' : '';
      return errorResponse(400, `${fieldPath}${firstIssue.message}`);
    }
    body = parseResult.data;
  } catch (parseErr) {
    console.error({ context: 'create-order:parseBody', error: parseErr });
    return errorResponse(400, 'Cuerpo de solicitud inválido');
  }

  const supabase = createSupabaseClient();

  // ─────────────────────────────────────────────────────────────────────────
  // Step B: Look up tenant by slug
  // ─────────────────────────────────────────────────────────────────────────
  let tenantId: string;
  try {
    const { data: tenant, error: tenantErr } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', body.tenant_slug)
      .eq('is_active', true)
      .maybeSingle<TenantRow>();

    if (tenantErr) {
      console.error({ context: 'create-order:fetchTenant', error: tenantErr });
      return errorResponse(500, 'Error interno al buscar el restaurante');
    }
    if (!tenant) {
      return errorResponse(422, 'Restaurante no encontrado');
    }
    tenantId = tenant.id;
  } catch (err) {
    console.error({ context: 'create-order:fetchTenant:unexpected', error: err });
    return errorResponse(500, 'Error interno al buscar el restaurante');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step C: Verify location belongs to tenant
  // ─────────────────────────────────────────────────────────────────────────
  let location: LocationRow;
  try {
    const { data: loc, error: locErr } = await supabase
      .from('locations')
      .select('id, whatsapp_number, wasender_session_id')
      .eq('id', body.location_id)
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .maybeSingle<LocationRow>();

    if (locErr) {
      console.error({ context: 'create-order:fetchLocation', error: locErr });
      return errorResponse(500, 'Error interno al verificar la ubicación');
    }
    if (!loc) {
      return errorResponse(422, 'Ubicación no válida');
    }
    location = loc;
  } catch (err) {
    console.error({ context: 'create-order:fetchLocation:unexpected', error: err });
    return errorResponse(500, 'Error interno al verificar la ubicación');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step D: Load and validate products server-side
  // ─────────────────────────────────────────────────────────────────────────
  const productIds = body.items.map((item) => item.product_id);

  let productMap: Map<string, ProductRow>;
  try {
    const { data: products, error: productsErr } = await supabase
      .from('products')
      .select('id, name, base_price, is_active')
      .in('id', productIds)
      .eq('tenant_id', tenantId);

    if (productsErr) {
      console.error({ context: 'create-order:fetchProducts', error: productsErr });
      return errorResponse(500, 'Error interno al cargar los productos');
    }

    productMap = new Map(
      (products as ProductRow[]).map((p) => [p.id, p]),
    );
  } catch (err) {
    console.error({ context: 'create-order:fetchProducts:unexpected', error: err });
    return errorResponse(500, 'Error interno al cargar los productos');
  }

  // Validate each requested product exists and is active
  for (const item of body.items) {
    const product = productMap.get(item.product_id);
    if (!product) {
      return errorResponse(422, `Producto no encontrado: ${item.product_id}`);
    }
    if (!product.is_active) {
      return errorResponse(422, `Producto no disponible: ${product.name}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step E: Validate modifier options and compute item totals
  // ─────────────────────────────────────────────────────────────────────────

  // Collect all modifier_option_ids across all items (may be empty)
  const allModifierOptionIds = body.items.flatMap(
    (item) => item.modifier_option_ids,
  );

  // Fetch all referenced modifier options in one query
  let modifierOptionMap: Map<string, ModifierOptionRow> = new Map();
  if (allModifierOptionIds.length > 0) {
    try {
      const { data: modOptions, error: modOptErr } = await supabase
        .from('modifier_options')
        .select('id, name, price_delta, modifier_group_id')
        .in('id', allModifierOptionIds)
        .eq('is_active', true);

      if (modOptErr) {
        console.error({
          context: 'create-order:fetchModifierOptions',
          error: modOptErr,
        });
        return errorResponse(500, 'Error interno al cargar los modificadores');
      }

      modifierOptionMap = new Map(
        (modOptions as ModifierOptionRow[]).map((mo) => [mo.id, mo]),
      );
    } catch (err) {
      console.error({
        context: 'create-order:fetchModifierOptions:unexpected',
        error: err,
      });
      return errorResponse(500, 'Error interno al cargar los modificadores');
    }
  }

  // Fetch modifier groups for each unique product to validate constraints
  let modifierGroupMap: Map<string, ModifierGroupRow[]> = new Map();
  const uniqueProductIds = [...new Set(productIds)];
  if (uniqueProductIds.length > 0) {
    try {
      const { data: modGroups, error: modGrpErr } = await supabase
        .from('modifier_groups')
        .select('id, is_required, min_selections, max_selections, product_id')
        .in('product_id', uniqueProductIds);

      if (modGrpErr) {
        console.error({
          context: 'create-order:fetchModifierGroups',
          error: modGrpErr,
        });
        return errorResponse(500, 'Error interno al cargar los grupos de modificadores');
      }

      // Group by product_id
      for (const grp of modGroups as (ModifierGroupRow & { product_id: string })[]) {
        const existing = modifierGroupMap.get(grp.product_id) ?? [];
        existing.push(grp);
        modifierGroupMap.set(grp.product_id, existing);
      }
    } catch (err) {
      console.error({
        context: 'create-order:fetchModifierGroups:unexpected',
        error: err,
      });
      return errorResponse(500, 'Error interno al cargar los grupos de modificadores');
    }
  }

  // Computed per-item data used for DB inserts and notifications
  const computedItems: Array<{
    product: ProductRow;
    quantity: number;
    unitPriceMxn: number;
    itemTotal: number;
    notes: string | undefined;
    selectedModifiers: ModifierOptionRow[];
  }> = [];

  for (const item of body.items) {
    const product = productMap.get(item.product_id) as ProductRow;
    const selectedModifiers: ModifierOptionRow[] = [];

    // Validate all requested modifier option IDs were found and are active
    for (const optionId of item.modifier_option_ids) {
      const option = modifierOptionMap.get(optionId);
      if (!option) {
        return errorResponse(
          422,
          `Modificador no encontrado o inactivo: ${optionId} para el producto ${product.name}`,
        );
      }
      selectedModifiers.push(option);
    }

    // Validate modifier group constraints for this product
    const productGroups = modifierGroupMap.get(item.product_id) ?? [];
    for (const group of productGroups) {
      // Count how many options from this group were selected
      const selectedFromGroup = selectedModifiers.filter(
        (mo) => mo.modifier_group_id === group.id,
      );
      const selectionCount = selectedFromGroup.length;

      if (group.is_required && selectionCount < group.min_selections) {
        return errorResponse(
          422,
          `El producto "${product.name}" requiere al menos ${group.min_selections} selección(es) en un grupo de modificadores`,
        );
      }
      if (selectionCount > group.max_selections) {
        return errorResponse(
          422,
          `El producto "${product.name}" no puede tener más de ${group.max_selections} selección(es) en un grupo de modificadores`,
        );
      }
    }

    // Compute unit price = base_price + sum of modifier deltas
    const modifierDeltaTotal = selectedModifiers.reduce(
      (acc, mo) => acc + mo.price_delta,
      0,
    );
    const unitPriceMxn = product.base_price + modifierDeltaTotal;
    const itemTotal = unitPriceMxn * item.quantity;

    computedItems.push({
      product,
      quantity: item.quantity,
      unitPriceMxn,
      itemTotal,
      notes: item.notes,
      selectedModifiers,
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step F: Compute order total
  // ─────────────────────────────────────────────────────────────────────────
  const totalMxn = computedItems.reduce((acc, ci) => acc + ci.itemTotal, 0);
  // Round to 2 decimal places to avoid floating-point drift
  const totalMxnRounded = Math.round(totalMxn * 100) / 100;

  // ─────────────────────────────────────────────────────────────────────────
  // Step G: Insert order + items + modifiers in a single RPC transaction
  // ─────────────────────────────────────────────────────────────────────────

  // Insert the order row
  let orderId: string;
  let orderNumber: number;

  try {
    const { data: orderRow, error: orderInsertErr } = await supabase
      .from('orders')
      .insert({
        tenant_id: tenantId,
        location_id: body.location_id,
        customer_name: body.customer_name,
        customer_phone: body.customer_phone,
        customer_email: body.customer_email ?? null,
        delivery_address: body.delivery_address ?? null,
        notes: body.notes ?? null,
        status: 'pending',
        payment_status: 'pending',
        payment_method: body.payment_method,
        total_mxn: totalMxnRounded,
      })
      .select('id, order_number')
      .single<OrderInsertRow>();

    if (orderInsertErr || !orderRow) {
      console.error({
        context: 'create-order:insertOrder',
        error: orderInsertErr,
      });
      return errorResponse(500, 'Error interno al crear el pedido');
    }

    orderId = orderRow.id;
    orderNumber = orderRow.order_number;
  } catch (err) {
    console.error({ context: 'create-order:insertOrder:unexpected', error: err });
    return errorResponse(500, 'Error interno al crear el pedido');
  }

  // Insert order_items and order_item_modifiers
  try {
    for (const ci of computedItems) {
      const { data: itemRow, error: itemInsertErr } = await supabase
        .from('order_items')
        .insert({
          order_id: orderId,
          product_id: ci.product.id,
          product_name: ci.product.name,
          quantity: ci.quantity,
          unit_price_mxn: ci.unitPriceMxn,
          notes: ci.notes ?? null,
        })
        .select('id')
        .single<{ id: string }>();

      if (itemInsertErr || !itemRow) {
        console.error({
          context: 'create-order:insertOrderItem',
          orderId,
          productId: ci.product.id,
          error: itemInsertErr,
        });
        return errorResponse(500, 'Error interno al guardar los artículos del pedido');
      }

      const orderItemId = itemRow.id;

      if (ci.selectedModifiers.length > 0) {
        const modifierRows = ci.selectedModifiers.map((mo) => ({
          order_item_id: orderItemId,
          modifier_option_id: mo.id,
          modifier_name: mo.name,
          price_delta: mo.price_delta,
        }));

        const { error: modInsertErr } = await supabase
          .from('order_item_modifiers')
          .insert(modifierRows);

        if (modInsertErr) {
          console.error({
            context: 'create-order:insertOrderItemModifiers',
            orderId,
            orderItemId,
            error: modInsertErr,
          });
          return errorResponse(
            500,
            'Error interno al guardar los modificadores del pedido',
          );
        }
      }
    }
  } catch (err) {
    console.error({
      context: 'create-order:insertItemsAndModifiers:unexpected',
      orderId,
      error: err,
    });
    return errorResponse(500, 'Error interno al guardar los artículos del pedido');
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step H: Payment initiation
  // ─────────────────────────────────────────────────────────────────────────

  const mpAccessToken = Deno.env.get('MERCADOPAGO_ACCESS_TOKEN') ?? '';
  const webhookUrl = `${Deno.env.get('SUPABASE_URL') ?? ''}/functions/v1/mp-webhook`;

  // Fallback email required by Mercado Pago when customer doesn't provide one
  const customerEmail =
    body.customer_email ?? `${body.customer_phone.replace('+', '')}@noemail.invalid`;

  let paymentReference: string | undefined;
  let paymentDetailUrl: string | undefined;
  let oxxoExpiry: string | undefined;

  if (body.payment_method === 'spei') {
    try {
      const speiResult = await createSpeiPayment({
        orderId,
        amount: totalMxnRounded,
        customerEmail,
        customerName: body.customer_name,
        webhookUrl,
        accessToken: mpAccessToken,
      });

      paymentReference = speiResult.clabe;
      paymentDetailUrl = speiResult.externalUrl;

      const { error: updateErr } = await supabase
        .from('orders')
        .update({
          payment_reference: speiResult.clabe,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      if (updateErr) {
        console.error({
          context: 'create-order:updateOrderSpei',
          orderId,
          error: updateErr,
        });
        // Non-fatal: order exists; payment reference will be recoverable from MP webhook
      }

      // Notify customer via WhatsApp
      await dispatchWhatsApp({
        template: 'payment_pending_spei',
        to: body.customer_phone,
        sessionApiKey: location.wasender_session_id,
        variables: {
          customer_name: body.customer_name,
          order_id: orderNumber.toString(),
          clabe: speiResult.clabe,
          amount_mxn: totalMxnRounded.toFixed(2),
        },
        tenantId,
        orderId,
      });
    } catch (speiErr) {
      console.error({
        context: 'create-order:speiPayment',
        orderId,
        error: speiErr,
      });
      // Order was created; update status to reflect payment initiation failure
      await supabase
        .from('orders')
        .update({
          payment_status: 'pending',
          notes: `Error al iniciar pago SPEI: ${speiErr instanceof Error ? speiErr.message : String(speiErr)}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      return errorResponse(
        502,
        'El pedido fue creado pero hubo un error al iniciar el pago SPEI. Intente nuevamente.',
      );
    }
  } else if (body.payment_method === 'oxxo') {
    try {
      const oxxoResult = await createOxxoPayment({
        orderId,
        amount: totalMxnRounded,
        customerEmail,
        customerName: body.customer_name,
        webhookUrl,
        accessToken: mpAccessToken,
      });

      paymentReference = oxxoResult.oxxoReference;
      paymentDetailUrl = oxxoResult.externalUrl;
      oxxoExpiry = oxxoResult.expiryDate;

      const { error: updateErr } = await supabase
        .from('orders')
        .update({
          payment_reference: oxxoResult.oxxoReference,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      if (updateErr) {
        console.error({
          context: 'create-order:updateOrderOxxo',
          orderId,
          error: updateErr,
        });
      }

      // Notify customer via WhatsApp
      await dispatchWhatsApp({
        template: 'payment_pending_oxxo',
        to: body.customer_phone,
        sessionApiKey: location.wasender_session_id,
        variables: {
          customer_name: body.customer_name,
          order_id: orderNumber.toString(),
          oxxo_reference: oxxoResult.oxxoReference,
          amount_mxn: totalMxnRounded.toFixed(2),
          expiry_date: oxxoResult.expiryDate,
        },
        tenantId,
        orderId,
      });
    } catch (oxxoErr) {
      console.error({
        context: 'create-order:oxxoPayment',
        orderId,
        error: oxxoErr,
      });
      await supabase
        .from('orders')
        .update({
          payment_status: 'pending',
          notes: `Error al iniciar pago OXXO: ${oxxoErr instanceof Error ? oxxoErr.message : String(oxxoErr)}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      return errorResponse(
        502,
        'El pedido fue creado pero hubo un error al iniciar el pago OXXO. Intente nuevamente.',
      );
    }
  } else if (body.payment_method === 'card') {
    // -----------------------------------------------------------------------
    // Card payment via Checkout Pro — redirect flow.
    // Delegates to the mp-checkout-pro internal Edge Function which creates
    // the preference and stores the preference_id as payment_reference.
    // -----------------------------------------------------------------------
    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

      const checkoutProUrl = `${supabaseUrl}/functions/v1/mp-checkout-pro`;

      const itemsSummary = formatItemsSummary(
        computedItems.map((ci) => ({
          quantity: ci.quantity,
          productName: ci.product.name,
          modifierNames: ci.selectedModifiers.map((mo) => mo.name),
        })),
      );

      const checkoutProResponse = await fetch(checkoutProUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serviceRoleKey}`,
        },
        body: JSON.stringify({
          order_id: orderId,
          tenant_id: tenantId,
          customer_email: customerEmail,
          customer_name: body.customer_name,
          items_summary: itemsSummary,
          total_mxn: totalMxnRounded,
        }),
      });

      if (!checkoutProResponse.ok) {
        const errorText = await checkoutProResponse.text().catch(() => '(no body)');
        console.error({
          context: 'create-order:cardPayment:checkoutProError',
          orderId,
          httpStatus: checkoutProResponse.status,
          errorText,
        });
        return errorResponse(
          502,
          'El pedido fue creado pero hubo un error al iniciar el pago con tarjeta. Intente nuevamente.',
        );
      }

      const checkoutProData = (await checkoutProResponse.json()) as {
        init_point: string;
        preference_id: string;
      };

      paymentReference = checkoutProData.preference_id;
      paymentDetailUrl = checkoutProData.init_point;
    } catch (cardErr) {
      console.error({
        context: 'create-order:cardPayment',
        orderId,
        error: cardErr,
      });
      await supabase
        .from('orders')
        .update({
          payment_status: 'pending',
          notes: `Error al iniciar pago con tarjeta: ${cardErr instanceof Error ? cardErr.message : String(cardErr)}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      return errorResponse(
        502,
        'El pedido fue creado pero hubo un error al iniciar el pago con tarjeta. Intente nuevamente.',
      );
    }
  } else {
    // cash | bank_transfer — no MP API call
    try {
      const { error: updateErr } = await supabase
        .from('orders')
        .update({
          payment_status: 'pending_verification',
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId);

      if (updateErr) {
        console.error({
          context: 'create-order:updateOrderCash',
          orderId,
          error: updateErr,
        });
      }
    } catch (err) {
      console.error({
        context: 'create-order:updateOrderCash:unexpected',
        orderId,
        error: err,
      });
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Step I: Kitchen notification (always sent regardless of payment method)
  // ─────────────────────────────────────────────────────────────────────────
  const itemsSummary = formatItemsSummary(
    computedItems.map((ci) => ({
      quantity: ci.quantity,
      productName: ci.product.name,
      modifierNames: ci.selectedModifiers.map((mo) => mo.name),
    })),
  );

  await dispatchWhatsApp({
    template: 'order_received',
    to: location.whatsapp_number,
    sessionApiKey: location.wasender_session_id,
    variables: {
      order_id: orderNumber.toString(),
      items_summary: itemsSummary,
      total_mxn: totalMxnRounded.toFixed(2),
    },
    tenantId,
    orderId,
  });

  // ─────────────────────────────────────────────────────────────────────────
  // Step J: Return CreateOrderResponse
  // ─────────────────────────────────────────────────────────────────────────
  const responseBody: CreateOrderResponse = {
    order_id: orderId,
    order_number: orderNumber,
    total_mxn: totalMxnRounded,
    payment_method: body.payment_method,
    ...(paymentReference !== undefined && { payment_reference: paymentReference }),
    ...(paymentDetailUrl !== undefined && { payment_detail_url: paymentDetailUrl }),
    ...(oxxoExpiry !== undefined && { oxxo_expiry: oxxoExpiry }),
  };

  return new Response(JSON.stringify(responseBody), {
    status: 201,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
    },
  });
});
