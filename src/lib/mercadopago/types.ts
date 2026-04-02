/**
 * Mercado Pago type definitions for Project Tapatío Cloud.
 *
 * Covers the two data shapes exchanged with the Mercado Pago API:
 *  - `MercadoPagoWebhookPayload`  — the POST body sent to our webhook endpoint
 *  - `MercadoPagoPaymentDetail`   — the response from GET /v1/payments/{id}
 */

// =============================================================================
// Webhook payload
// =============================================================================

/**
 * Payload delivered by Mercado Pago to POST /functions/v1/mp-webhook.
 *
 * Mercado Pago sends this for every payment lifecycle event. We act on
 * `payment.created` and `payment.updated` actions only.
 */
export interface MercadoPagoWebhookPayload {
  /** Lifecycle event type, e.g. "payment.created" or "payment.updated" */
  action: 'payment.created' | 'payment.updated';
  /** Mercado Pago API version string, e.g. "v1" */
  api_version: string;
  /** Object containing the numeric payment identifier */
  data: { id: string };
  /** ISO-8601 datetime string when this notification was created */
  date_created: string;
  /** Numeric notification ID (unique per delivery attempt) */
  id: number;
  /** Whether the notification originates from production (`true`) or sandbox (`false`) */
  live_mode: boolean;
  /** Top-level resource type — always "payment" for payment notifications */
  type: 'payment';
  /** Mercado Pago user (seller) account identifier */
  user_id: string;
}

// =============================================================================
// Payment detail
// =============================================================================

/**
 * Bank transfer / OXXO-specific details returned within a payment resource.
 *
 * Present only for `spei` and `oxxo` payment methods; `null` for card payments.
 */
export interface MercadoPagoTransactionDetails {
  /** Redirect URL shown to the customer to complete the payment (OXXO voucher, SPEI instructions) */
  external_resource_url: string;
  /** Financial institution name or code */
  financial_institution: string;
  /** Bank transfer confirmation identifier (SPEI CLABE reference or OXXO reference) */
  bank_transfer_id: string;
}

// =============================================================================
// Payment creation — SPEI (bank transfer)
// =============================================================================

/**
 * Request body for creating a SPEI bank-transfer payment via
 * POST https://api.mercadopago.com/v1/payments.
 */
export interface MercadoPagoSpeiPaymentRequest {
  transaction_amount: number;
  description: string;
  /** Always 'bank_transfer' for SPEI payments. */
  payment_method_id: 'bank_transfer';
  payer: {
    email: string;
    first_name: string;
    last_name: string;
    identification: {
      /** Fiscal identification type. Use 'RFC' for Mexican customers. */
      type: 'RFC';
      /** Customer RFC; use 'XAXX010101000' as the generic public RFC. */
      number: string;
    };
  };
  /** Our internal order UUID; used as correlation key in the webhook. */
  external_reference: string;
  /** Our webhook URL that Mercado Pago will POST lifecycle events to. */
  notification_url: string;
}

/**
 * Response body returned by Mercado Pago when a SPEI payment is created.
 */
export interface MercadoPagoSpeiPaymentResponse {
  /** Mercado Pago numeric payment identifier. */
  id: number;
  /** Lifecycle status — typically 'pending' immediately after creation. */
  status: string;
  transaction_details: {
    /** URL shown to the customer with SPEI transfer instructions. */
    external_resource_url: string;
    /** Financial institution name, e.g. "STP". */
    financial_institution: string;
    /** CLABE (18-digit account number) the customer must transfer to. */
    bank_transfer_id: string;
  };
}

// =============================================================================
// Payment creation — OXXO (cash voucher)
// =============================================================================

/**
 * Request body for creating an OXXO cash-voucher payment via
 * POST https://api.mercadopago.com/v1/payments.
 */
export interface MercadoPagoOxxoPaymentRequest {
  transaction_amount: number;
  description: string;
  /** Always 'oxxo' for OXXO voucher payments. */
  payment_method_id: 'oxxo';
  payer: {
    email: string;
    first_name: string;
  };
  /** Our internal order UUID; used as correlation key in the webhook. */
  external_reference: string;
  /** Our webhook URL that Mercado Pago will POST lifecycle events to. */
  notification_url: string;
  /** ISO-8601 datetime after which the voucher is no longer payable; set to 48 h from now. */
  date_of_expiration: string;
}

/**
 * Response body returned by Mercado Pago when an OXXO payment is created.
 */
export interface MercadoPagoOxxoPaymentResponse {
  /** Mercado Pago numeric payment identifier. */
  id: number;
  /** Lifecycle status — typically 'pending' immediately after creation. */
  status: string;
  transaction_details: {
    /** URL of the printable OXXO payment voucher. */
    external_resource_url: string;
  };
  /** Barcode data for the OXXO reference number. */
  barcode?: {
    /** 16-digit OXXO payment reference. */
    content: string;
  };
  /** ISO-8601 datetime when the OXXO voucher expires. */
  date_of_expiration: string;
}

// =============================================================================
// Checkout Pro — preference creation
// =============================================================================

/**
 * Request parameters for creating a Checkout Pro preference.
 * Passed to `createCheckoutPro()`.
 */
export interface CheckoutProRequest {
  /** Our internal order UUID; stored as `external_reference` in the preference. */
  order_id: string;
  /** Tenant UUID — used for logging and internal routing only. */
  tenant_id: string;
  /** Line items for the preference. */
  items: Array<{
    title: string;
    quantity: number;
    unit_price: number;
    currency_id: 'MXN';
  }>;
  /** Payer pre-fill data shown on the Checkout Pro form. */
  payer: {
    email: string;
    name: string;
  };
  /**
   * URLs Mercado Pago redirects the customer to after the payment flow.
   * All three must be publicly reachable HTTPS addresses.
   */
  back_urls: {
    success: string;
    failure: string;
    pending: string;
  };
  /** Publicly reachable URL that Mercado Pago will POST IPN notifications to. */
  notification_url: string;
}

/**
 * Successful response returned by `createCheckoutPro()`.
 */
export interface CheckoutProResponse {
  /** Redirect URL that initiates the Checkout Pro payment flow for the customer. */
  init_point: string;
  /** Mercado Pago preference identifier (prefix `MP-`). */
  preference_id: string;
}

/**
 * Relevant subset of the Mercado Pago Preference resource returned by
 * POST https://api.mercadopago.com/checkout/preferences.
 *
 * Only the fields consumed by `createCheckoutPro` are declared here.
 */
export interface MercadoPagoPreference {
  /** Preference UUID assigned by Mercado Pago. */
  id: string;
  /** Redirect URL to start the hosted Checkout Pro payment form. */
  init_point: string;
  /** Redirect URL for the Mercado Pago sandbox environment. */
  sandbox_init_point: string;
}

// =============================================================================
// Payment detail (webhook fetch)
// =============================================================================

/**
 * Full payment resource returned by GET https://api.mercadopago.com/v1/payments/{id}.
 *
 * Only the fields consumed by the webhook handler are declared here; the
 * actual API response contains many more fields that we intentionally ignore.
 */
export interface MercadoPagoPaymentDetail {
  /** Mercado Pago numeric payment identifier */
  id: number;
  /**
   * Current lifecycle status of the payment.
   * - `pending`   — awaiting customer action (SPEI / OXXO not yet paid)
   * - `approved`  — funds confirmed; trigger kitchen notification flow
   * - `rejected`  — declined (card) or expired (OXXO)
   * - `cancelled` — voided before completion
   * - `expired`   — OXXO voucher expired without payment
   */
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'expired';
  /**
   * Our internal order UUID passed as `external_reference` when creating the
   * Mercado Pago preference. Used to look up the order in the database.
   */
  external_reference: string;
  /** Total charged to the customer in MXN */
  transaction_amount: number;
  /** Mercado Pago payment method identifier, e.g. "oxxo", "spei", "visa" */
  payment_method_id: string;
  /**
   * ISO-8601 datetime when the payment was approved.
   * `null` while the payment is still pending or if it was not approved.
   */
  date_approved: string | null;
  /**
   * Bank transfer / OXXO-specific transaction metadata.
   * `null` for card payments.
   */
  transaction_details: MercadoPagoTransactionDetails | null;
}
