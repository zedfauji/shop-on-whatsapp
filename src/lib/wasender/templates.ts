/**
 * WhatsApp message templates for Project Tapatío Cloud.
 *
 * All templates are written in Mexican Spanish. Variable placeholders use the
 * `{{variable_name}}` syntax and are substituted at send-time via
 * `interpolateTemplate`.
 */

import type { WhatsAppTemplateId } from './types.ts';

// =============================================================================
// Template strings
// =============================================================================

/**
 * Map of every supported template identifier to its raw text content.
 *
 * Kitchen-facing templates (e.g. `order_received`) use WhatsApp markdown
 * bold (`*...*`) and emoji for quick visual scanning on a kitchen display.
 * Customer-facing templates keep a conversational, professional tone.
 */
export const TEMPLATES: Record<WhatsAppTemplateId, string> = {
  order_received:
    '🍽️ *Nuevo pedido #{{order_id}}*\n{{items_summary}}\n\n*Total: ${{total_mxn}} MXN*',

  payment_pending_spei:
    'Hola, {{customer_name}}. Su pedido #{{order_id}} está en espera de pago.\n\n' +
    'Realice su transferencia SPEI a:\n' +
    '*CLABE:* {{clabe}}\n' +
    '*Banco:* STP\n' +
    '*Monto:* ${{amount_mxn}} MXN\n\n' +
    'Su pedido se confirmará automáticamente al recibir el pago.',

  payment_pending_oxxo:
    'Hola, {{customer_name}}. Pague su pedido #{{order_id}} en cualquier OXXO.\n\n' +
    '*Referencia:* {{oxxo_reference}}\n' +
    '*Monto:* ${{amount_mxn}} MXN\n' +
    '*Válido hasta:* {{expiry_date}}\n\n' +
    'Presentar este número en caja.',

  order_confirmed:
    '✅ Hola, {{customer_name}}. Su pedido #{{order_id}} ha sido confirmado.\n\n' +
    'Tiempo estimado de entrega: {{eta_minutes}} minutos.\n\n' +
    '¡Gracias por su compra!',

  order_ready:
    '🎉 {{customer_name}}, tu pedido está listo para recoger en {{location_name}}. ¡Te esperamos!',

  payment_rejected:
    'Lo sentimos, {{customer_name}}. El pago de su pedido #{{order_id}} fue rechazado. ' +
    'Por favor, intente nuevamente o elija otro método de pago.',
};

// =============================================================================
// Interpolation helper
// =============================================================================

/**
 * Renders a template by substituting all `{{key}}` placeholders with the
 * corresponding values from `variables`.
 *
 * Substitution is global — every occurrence of a given placeholder is
 * replaced, not just the first. Any placeholder that has no matching key in
 * `variables` is left as-is so the caller can detect missing values.
 *
 * @param templateId - The identifier of the template to render.
 * @param variables  - Key/value map where keys match placeholder names.
 * @returns           The fully interpolated message string.
 *
 * @example
 * interpolateTemplate('order_ready', {
 *   customer_name: 'María',
 *   location_name: 'Tapatío Centro',
 * });
 * // → '🎉 María, tu pedido está listo para recoger en Tapatío Centro. ¡Te esperamos!'
 */
export function interpolateTemplate(
  templateId: WhatsAppTemplateId,
  variables: Record<string, string>,
): string {
  let text = TEMPLATES[templateId];

  for (const [key, value] of Object.entries(variables)) {
    text = text.replaceAll(`{{${key}}}`, value);
  }

  return text;
}
