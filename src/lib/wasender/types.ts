/**
 * Wasender WhatsApp dispatch type definitions for Project Tapatío Cloud.
 *
 * These types describe the contract between internal callers (Edge Functions,
 * server-side logic) and the Wasender API that delivers WhatsApp messages on
 * behalf of each tenant location.
 */

// =============================================================================
// Template identifiers
// =============================================================================

/**
 * All supported WhatsApp message template identifiers.
 * Each value maps to a localised Spanish template string in `templates.ts`.
 */
export type WhatsAppTemplateId =
  | 'order_received'
  | 'payment_pending_spei'
  | 'payment_pending_oxxo'
  | 'order_confirmed'
  | 'order_ready'
  | 'payment_rejected';

// =============================================================================
// Internal request / response shapes
// =============================================================================

/**
 * Request body accepted by the `wasender-send` Edge Function.
 *
 * All fields are required unless noted optional. The function validates
 * this payload with Zod before dispatching.
 */
export interface SendWhatsAppRequest {
  /** Template to render and send. */
  template: WhatsAppTemplateId;
  /** Recipient phone number in E.164 format, e.g. "+521XXXXXXXXXX". */
  to: string;
  /** Wasender session API key scoped to the sender location. */
  sessionApiKey: string;
  /** Key/value pairs substituted into the template's `{{placeholder}}` slots. */
  variables: Record<string, string>;
  /** UUID of the tenant that owns this send — used for billing event insertion. */
  tenant_id: string;
  /**
   * UUID of the order this message relates to.
   * Required when `template === 'order_received'` so that
   * `orders.whatsapp_sent_at` can be updated.
   * Optional for all other templates.
   */
  order_id?: string;
}

// =============================================================================
// Wasender API payload
// =============================================================================

/**
 * Request body sent to `POST https://www.wasenderapi.com/api/send-message`.
 *
 * The `session` field carries the per-location API key obtained from the
 * tenant configuration; it is NOT the global `WASENDER_API_KEY` secret.
 * The global key is sent as the `Authorization: Bearer` header.
 */
export interface WasenderApiPayload {
  /** Wasender session identifier for the sender location. */
  session: string;
  /** Recipient phone number in E.164 format. */
  to: string;
  /** Fully interpolated message text to deliver via WhatsApp. */
  text: string;
}

// =============================================================================
// Wasender API response
// =============================================================================

/**
 * Response body returned by `POST https://www.wasenderapi.com/api/send-message`.
 */
export interface WasenderApiResponse {
  /** `true` when the message was accepted by the Wasender gateway. */
  success: boolean;
  /** Wasender-assigned message identifier — present on success. */
  message_id?: string;
  /** Unix epoch (seconds) when the message was accepted — present on success. */
  timestamp?: number;
  /** Human-readable error description — present on failure. */
  error?: string;
}

// =============================================================================
// Internal typed error
// =============================================================================

/**
 * Structured error thrown when the Wasender API returns a non-retryable
 * non-2xx status code.
 */
export interface WasenderDispatchError {
  context: 'sendMessage';
  template: WhatsAppTemplateId;
  to: string;
  httpStatus: number;
  apiError?: string;
}
