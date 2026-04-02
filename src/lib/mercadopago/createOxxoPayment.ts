/**
 * Mercado Pago OXXO payment creation helper.
 *
 * Wraps the POST /v1/payments call for Mexican OXXO cash-voucher payments.
 * The caller is responsible for persisting the returned OXXO reference to the order.
 */

import type {
  MercadoPagoOxxoPaymentRequest,
  MercadoPagoOxxoPaymentResponse,
} from './types.ts';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** OXXO vouchers expire 48 hours after creation. */
const OXXO_EXPIRY_HOURS = 48;

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface CreateOxxoPaymentParams {
  /** UUID of the order in our database — sent as external_reference to MP. */
  orderId: string;
  /** Payment amount in MXN. Must be a positive number. */
  amount: number;
  /** Customer e-mail address; required by Mercado Pago. */
  customerEmail: string;
  /** Full name of the customer; only the first name is sent for OXXO. */
  customerName: string;
  /** Our publicly reachable webhook URL for Mercado Pago lifecycle notifications. */
  webhookUrl: string;
  /** Mercado Pago Access Token (production or sandbox). */
  accessToken: string;
}

export interface CreateOxxoPaymentResult {
  /** 16-digit OXXO barcode reference the customer shows at the store. */
  oxxoReference: string;
  /** ISO-8601 datetime when the voucher expires (48 h from creation). */
  expiryDate: string;
  /** URL of the printable OXXO voucher hosted by Mercado Pago. */
  externalUrl: string;
}

/**
 * Creates an OXXO cash-voucher payment with Mercado Pago and returns the
 * barcode reference and expiry date needed to instruct the customer.
 *
 * @throws {Error} when the Mercado Pago API returns a non-2xx status.
 */
export async function createOxxoPayment(
  params: CreateOxxoPaymentParams,
): Promise<CreateOxxoPaymentResult> {
  const { orderId, amount, customerEmail, customerName, webhookUrl, accessToken } =
    params;

  // Set expiry 48 hours from now in ISO 8601 format.
  const expiryDate = new Date(
    Date.now() + OXXO_EXPIRY_HOURS * 60 * 60 * 1000,
  ).toISOString();

  // Only first name is sent for OXXO payers.
  const spaceIndex = customerName.indexOf(' ');
  const firstName =
    spaceIndex === -1 ? customerName : customerName.slice(0, spaceIndex);

  const requestBody: MercadoPagoOxxoPaymentRequest = {
    transaction_amount: amount,
    description: `Pedido #${orderId.slice(0, 8).toUpperCase()}`,
    payment_method_id: 'oxxo',
    payer: {
      email: customerEmail,
      first_name: firstName,
    },
    external_reference: orderId,
    notification_url: webhookUrl,
    date_of_expiration: expiryDate,
  };

  let response: Response;
  try {
    response = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(requestBody),
    });
  } catch (fetchError) {
    console.error({
      context: 'createOxxoPayment:fetch',
      orderId,
      error: fetchError,
    });
    throw new Error(
      `Error de red al crear pago OXXO: ${fetchError instanceof Error ? fetchError.message : String(fetchError)}`,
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
      context: 'createOxxoPayment:apiError',
      orderId,
      httpStatus: response.status,
      errorBody,
    });
    throw new Error(
      `Mercado Pago rechazó el pago OXXO (HTTP ${response.status})`,
    );
  }

  let data: MercadoPagoOxxoPaymentResponse;
  try {
    data = (await response.json()) as MercadoPagoOxxoPaymentResponse;
  } catch (parseError) {
    console.error({
      context: 'createOxxoPayment:parseResponse',
      orderId,
      error: parseError,
    });
    throw new Error('Respuesta inesperada de Mercado Pago al crear pago OXXO');
  }

  const oxxoReference = data.barcode?.content ?? '';
  if (!oxxoReference) {
    console.error({
      context: 'createOxxoPayment:missingBarcode',
      orderId,
      mpPaymentId: data.id,
    });
    throw new Error(
      'Mercado Pago no devolvió la referencia OXXO (barcode.content vacío)',
    );
  }

  console.log({
    context: 'createOxxoPayment:success',
    orderId,
    mpPaymentId: data.id,
    status: data.status,
    expiryDate: data.date_of_expiration,
  });

  return {
    oxxoReference,
    expiryDate: data.date_of_expiration,
    externalUrl: data.transaction_details.external_resource_url,
  };
}
