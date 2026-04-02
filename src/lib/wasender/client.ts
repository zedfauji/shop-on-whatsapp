/**
 * Wasender API client for Project Tapatío Cloud.
 *
 * Provides `sendMessage`, the single function used by the `wasender-send`
 * Edge Function to dispatch WhatsApp messages via the Wasender gateway.
 *
 * Behaviour:
 *  - Interpolates the chosen template with caller-supplied variables.
 *  - Sends a POST request to the Wasender API with the correct auth header.
 *  - On HTTP 429 (rate-limited): waits 1 000 ms then retries exactly once.
 *  - On any other non-2xx response: throws a typed `WasenderDispatchError`.
 *  - All errors are logged with structured context before propagating.
 */

import { interpolateTemplate } from './templates.ts';
import type {
  SendWhatsAppRequest,
  WasenderApiPayload,
  WasenderApiResponse,
  WasenderDispatchError,
} from './types.ts';

// =============================================================================
// Constants
// =============================================================================

const WASENDER_API_URL = 'https://www.wasenderapi.com/api/send-message';
const RATE_LIMIT_RETRY_DELAY_MS = 1_000;

// =============================================================================
// Internal helpers
// =============================================================================

/**
 * Returns the global Wasender API key from the runtime environment.
 * Throws immediately if the variable is absent to fail fast on
 * misconfigured deployments.
 */
function getWasenderApiKey(): string {
  const key = Deno.env.get('WASENDER_API_KEY');
  if (!key) {
    throw new Error('Missing required environment variable: WASENDER_API_KEY');
  }
  return key;
}

/**
 * Executes a single HTTP POST to the Wasender API.
 *
 * @param apiPayload - The serialisable request body.
 * @param apiKey     - Global Wasender API key for the `Authorization` header.
 * @returns           The raw `Response` object (caller checks status code).
 */
async function postToWasender(
  apiPayload: WasenderApiPayload,
  apiKey: string,
): Promise<Response> {
  return fetch(WASENDER_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + apiKey,
    },
    body: JSON.stringify(apiPayload),
  });
}

/**
 * Parses the Wasender API response body as JSON.
 * Falls back to a minimal failure object if the body cannot be parsed
 * (e.g. empty body on some 5xx responses).
 */
async function parseApiResponse(response: Response): Promise<WasenderApiResponse> {
  try {
    return (await response.json()) as WasenderApiResponse;
  } catch {
    return { success: false, error: `HTTP ${response.status} — unparseable body` };
  }
}

// =============================================================================
// Public API
// =============================================================================

/**
 * Sends a WhatsApp message via the Wasender API.
 *
 * The function:
 * 1. Resolves the template text and interpolates `payload.variables`.
 * 2. POSTs to the Wasender API.
 * 3. Retries once after 1 s if the API responds with HTTP 429.
 * 4. Throws a `WasenderDispatchError` (as a plain `Error` with `.cause`)
 *    for any other non-2xx status.
 *
 * @param payload - Validated `SendWhatsAppRequest` from the Edge Function.
 * @returns         The `WasenderApiResponse` from the gateway on success.
 * @throws          `Error` wrapping a `WasenderDispatchError` on failure.
 */
export async function sendMessage(
  payload: SendWhatsAppRequest,
): Promise<WasenderApiResponse> {
  try {
    const apiKey = getWasenderApiKey();

    const text = interpolateTemplate(payload.template, payload.variables);

    const apiPayload: WasenderApiPayload = {
      session: payload.sessionApiKey,
      to: payload.to,
      text,
    };

    let response = await postToWasender(apiPayload, apiKey);

    // Handle rate limiting: wait 1 s then retry once.
    if (response.status === 429) {
      await new Promise<void>((resolve) => setTimeout(resolve, RATE_LIMIT_RETRY_DELAY_MS));
      response = await postToWasender(apiPayload, apiKey);
    }

    // Parse the response body regardless of status (error payloads contain detail).
    const apiResponse = await parseApiResponse(response);

    // Treat any non-2xx status (after a possible 429 retry) as a hard failure.
    if (!response.ok) {
      const dispatchError: WasenderDispatchError = {
        context: 'sendMessage',
        template: payload.template,
        to: payload.to,
        httpStatus: response.status,
        apiError: apiResponse.error,
      };

      console.error(dispatchError);

      throw new Error(
        `Wasender API error: HTTP ${response.status} — ${apiResponse.error ?? 'unknown error'}`,
        { cause: dispatchError },
      );
    }

    return apiResponse;
  } catch (error) {
    // Re-throw errors that we already structured above without double-logging.
    // Log only unexpected errors (e.g. network failures, env var missing).
    const isDispatchError =
      error instanceof Error &&
      error.cause !== null &&
      typeof error.cause === 'object' &&
      (error.cause as Record<string, unknown>)['context'] === 'sendMessage';

    if (!isDispatchError) {
      console.error({
        context: 'sendMessage',
        template: payload.template,
        to: payload.to,
        error,
      });
    }

    throw error;
  }
}
