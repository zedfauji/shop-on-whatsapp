/**
 * Mercado Pago SPEI payment creation helper.
 *
 * Wraps the POST /v1/payments call for Mexican bank-transfer (SPEI) payments.
 * The caller is responsible for persisting the returned CLABE to the order.
 */

import type {
  MercadoPagoSpeiPaymentRequest,
  MercadoPagoSpeiPaymentResponse,
} from './types.ts';

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface CreateSpeiPaymentParams {
  /** UUID of the order in our database — sent as external_reference to MP. */
  orderId: string;
  /** Payment amount in MXN. Must be a positive number. */
  amount: number;
  /** Customer e-mail address; required by Mercado Pago. */
  customerEmail: string;
  /** Full name of the customer; split on the first space for first/last name. */
  customerName: string;
  /** Our publicly reachable webhook URL for Mercado Pago lifecycle notifications. */
  webhookUrl: string;
  /** Mercado Pago Access Token (production or sandbox). */
  accessToken: string;
}

export interface CreateSpeiPaymentResult {
  /** 18-digit CLABE the customer must wire to. */
  clabe: string;
  /** Financial institution name, e.g. "STP". */
  bankName: string;
  /** URL of the SPEI transfer instructions page hosted by Mercado Pago. */
  externalUrl: string;
}

/**
 * Creates a SPEI bank-transfer payment with Mercado Pago and returns the
 * CLABE number and associated metadata needed to instruct the customer.
 *
 * @throws {Error} when the Mercado Pago API returns a non-2xx status.
 */
export async function createSpeiPayment(
  params: CreateSpeiPaymentParams,
): Promise<CreateSpeiPaymentResult> {
  const { orderId, amount, customerEmail, customerName, webhookUrl, accessToken } =
    params;

  // Split customer name into first / last name.
  // If no space is present the entire string becomes first_name and last_name is empty.
  const spaceIndex = customerName.indexOf(' ');
  const firstName =
    spaceIndex === -1 ? customerName : customerName.slice(0, spaceIndex);
  const lastName =
    spaceIndex === -1 ? '' : customerName.slice(spaceIndex + 1);

  const requestBody: MercadoPagoSpeiPaymentRequest = {
    transaction_amount: amount,
    description: `Pedido #${orderId.slice(0, 8).toUpperCase()}`,
    payment_method_id: 'bank_transfer',
    payer: {
      email: customerEmail,
      first_name: firstName,
      last_name: lastName,
      identification: {
        type: 'RFC',
        // Generic public RFC used for customers without a registered RFC.
        number: 'XAXX010101000',
      },
    },
    external_reference: orderId,
    notification_url: webhookUrl,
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
      context: 'createSpeiPayment:fetch',
      orderId,
      error: fetchError,
    });
    throw new Error(
      `Error de red al crear pago SPEI: ${fetchError instanceof Error ? fetchError.message : String(fetchError)}`,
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
      context: 'createSpeiPayment:apiError',
      orderId,
      httpStatus: response.status,
      errorBody,
    });
    throw new Error(
      `Mercado Pago rechazó el pago SPEI (HTTP ${response.status})`,
    );
  }

  let data: MercadoPagoSpeiPaymentResponse;
  try {
    data = (await response.json()) as MercadoPagoSpeiPaymentResponse;
  } catch (parseError) {
    console.error({
      context: 'createSpeiPayment:parseResponse',
      orderId,
      error: parseError,
    });
    throw new Error('Respuesta inesperada de Mercado Pago al crear pago SPEI');
  }

  console.log({
    context: 'createSpeiPayment:success',
    orderId,
    mpPaymentId: data.id,
    status: data.status,
  });

  return {
    clabe: data.transaction_details.bank_transfer_id,
    bankName: data.transaction_details.financial_institution,
    externalUrl: data.transaction_details.external_resource_url,
  };
}
