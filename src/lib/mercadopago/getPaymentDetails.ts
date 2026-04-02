/**
 * Mercado Pago payment detail fetcher for Project Tapatío Cloud.
 *
 * Wraps the GET /v1/payments/{id} endpoint of the Mercado Pago REST API.
 * This is called from the mp-webhook Edge Function after verifying the
 * incoming webhook signature, to retrieve the authoritative payment state.
 */

import type { MercadoPagoPaymentDetail } from './types.ts';

/** Base URL for the Mercado Pago REST API. */
const MP_API_BASE = 'https://api.mercadopago.com';

// =============================================================================
// Error types
// =============================================================================

/**
 * Thrown when the Mercado Pago API returns a non-200 HTTP status.
 * Carries enough context for structured logging and downstream decision-making.
 */
export class MercadoPagoApiError extends Error {
  /** HTTP status code returned by Mercado Pago */
  readonly status: number;
  /** Payment identifier that was requested */
  readonly paymentId: string;
  /** Raw response body text (may be empty for network-level errors) */
  readonly responseBody: string;

  constructor(paymentId: string, status: number, responseBody: string) {
    super(
      `Mercado Pago API error fetching payment ${paymentId}: HTTP ${status}`,
    );
    this.name = 'MercadoPagoApiError';
    this.status = status;
    this.paymentId = paymentId;
    this.responseBody = responseBody;
  }
}

// =============================================================================
// Public API
// =============================================================================

/**
 * Retrieves the current state of a Mercado Pago payment.
 *
 * Makes an authenticated GET request to
 * `https://api.mercadopago.com/v1/payments/{paymentId}` and returns the
 * parsed response body as a `MercadoPagoPaymentDetail`.
 *
 * @param paymentId   - The numeric payment ID string received in the webhook
 *                      payload (`data.id`).
 * @param accessToken - A valid Mercado Pago access token with `read` scope
 *                      (stored as `MP_ACCESS_TOKEN` environment variable).
 * @returns The payment detail object from the Mercado Pago API.
 * @throws {MercadoPagoApiError} if the API responds with a non-200 status.
 * @throws {Error} for network-level failures (DNS, timeout, TLS errors).
 */
export async function getPaymentDetails(
  paymentId: string,
  accessToken: string,
): Promise<MercadoPagoPaymentDetail> {
  try {
    const response = await fetch(
      `${MP_API_BASE}/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      },
    );

    const responseBody = await response.text();

    if (!response.ok) {
      throw new MercadoPagoApiError(paymentId, response.status, responseBody);
    }

    return JSON.parse(responseBody) as MercadoPagoPaymentDetail;
  } catch (error) {
    console.error({
      context: 'getPaymentDetails',
      paymentId,
      error,
    });
    throw error;
  }
}
