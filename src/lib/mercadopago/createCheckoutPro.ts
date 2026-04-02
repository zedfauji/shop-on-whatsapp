/**
 * Mercado Pago Checkout Pro preference creation helper.
 *
 * Wraps POST https://api.mercadopago.com/checkout/preferences to create a
 * hosted payment preference. The returned `init_point` URL is sent to the
 * customer so they can complete card (or any other MP-supported) payment.
 *
 * The preference expires after 24 hours to avoid orphaned sessions.
 */

import type {
  CheckoutProRequest,
  CheckoutProResponse,
  MercadoPagoPreference,
} from './types.ts';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Creates a Checkout Pro payment preference with Mercado Pago.
 *
 * @param params - Preference configuration plus the caller's Access Token.
 * @returns `{ init_point, preference_id }` on success.
 * @throws {Error} when the Mercado Pago API returns a non-2xx status or when
 *   the network request fails entirely.
 */
export async function createCheckoutPro(
  params: CheckoutProRequest & { accessToken: string },
): Promise<CheckoutProResponse> {
  const {
    order_id,
    items,
    payer,
    back_urls,
    notification_url,
    accessToken,
  } = params;

  // Preference expires exactly 24 hours from now
  const expirationDateTo = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const preferenceBody = {
    items,
    payer,
    back_urls,
    notification_url,
    external_reference: order_id,
    expires: true,
    expiration_date_to: expirationDateTo,
  };

  let response: Response;
  try {
    response = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(preferenceBody),
    });
  } catch (fetchError) {
    console.error({
      context: 'createCheckoutPro',
      orderId: order_id,
      error: fetchError,
    });
    throw new Error(
      `Network error while creating Checkout Pro preference: ${
        fetchError instanceof Error ? fetchError.message : String(fetchError)
      }`,
    );
  }

  if (!response.ok) {
    let errorBody: unknown;
    try {
      errorBody = await response.json();
    } catch {
      errorBody = await response.text();
    }
    console.error({
      context: 'createCheckoutPro',
      orderId: order_id,
      httpStatus: response.status,
      errorBody,
    });
    throw new Error(
      `Mercado Pago rejected the Checkout Pro preference (HTTP ${response.status})`,
    );
  }

  let data: MercadoPagoPreference;
  try {
    data = (await response.json()) as MercadoPagoPreference;
  } catch (parseError) {
    console.error({
      context: 'createCheckoutPro',
      orderId: order_id,
      error: parseError,
    });
    throw new Error(
      'Unexpected response from Mercado Pago while creating Checkout Pro preference',
    );
  }

  console.log({
    context: 'createCheckoutPro:success',
    orderId: order_id,
    preferenceId: data.id,
  });

  return {
    init_point: data.init_point,
    preference_id: data.id,
  };
}
