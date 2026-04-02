# Wasender API Integration Specification
*Project Tapatío Cloud — WhatsApp Dispatch Layer*

---

## Configuration

| Parameter | Value |
|-----------|-------|
| Base URL | `https://www.wasenderapi.com/api` |
| Auth | `Authorization: Bearer {SESSION_API_KEY}` |
| Send Endpoint | `POST /api/send-message` |
| Mexican phone format | `521XXXXXXXXXX` (country code 52, then 1, then 10-digit number) |

**API Key Management:**
- Each location has its own Wasender session and API key stored in `locations.wasender_session_id`
- API keys stored as Supabase Vault secrets, referenced by session ID
- Personal Access Token (PAT) used for session management at account level

---

## Send Message Payload Schema

```typescript
interface WasenderTextMessage {
  to: string;       // "521XXXXXXXXXX" — E.164 without leading +
  text: string;     // Message body (supports bold with *text*, newlines with \n)
}

interface WasenderImageMessage {
  to: string;
  image: {
    url: string;    // Public HTTPS URL to image
    caption?: string;
  };
}

type WasenderMessage = WasenderTextMessage | WasenderImageMessage;

interface WasenderSuccessResponse {
  success: true;
  message_id: string;
  timestamp: number;
}

interface WasenderErrorResponse {
  success: false;
  error: string;
  code?: number;
}
```

---

## WhatsApp Message Templates

All customer-facing messages use **usted** form (formal). Kitchen/internal messages use **tú** form (informal).

---

### Template: `order_received`

**Trigger:** New order created → sent to **kitchen WhatsApp number**
**Language:** Internal (tú form)

```
🍽️ *Nuevo pedido #{{order_id}}*

{{items_summary}}

───────────────
*Total: ${{total_mxn}} MXN*
*Método de pago:* {{payment_method}}
*Cliente:* {{customer_name}} ({{customer_phone}})
{{#if delivery_address}}*Dirección:* {{delivery_address}}{{/if}}
{{#if notes}}*Notas:* {{notes}}{{/if}}
```

**Variables:**
| Variable | Type | Example |
|----------|------|---------|
| `order_id` | string | Last 8 chars of UUID: `A3F2C891` |
| `items_summary` | string | "• 2x Smash Burger con queso +$20\n• 1x Coca-Cola" |
| `total_mxn` | string | `"350.00"` |
| `payment_method` | string | `"SPEI"` / `"OXXO"` / `"Efectivo"` |
| `customer_name` | string | `"Juan García"` |
| `customer_phone` | string | `"(55) 1234-5678"` |
| `delivery_address` | string | Optional; omit block if null |
| `notes` | string | Optional; omit block if null |

---

### Template: `payment_pending_spei`

**Trigger:** SPEI order created → sent to **customer**
**Language:** Formal (usted)

```
Hola, {{customer_name}}. Su pedido #{{order_id}} está en espera de pago.

Realice su transferencia SPEI a:
*CLABE:* {{clabe}}
*Banco:* STP
*Monto:* ${{amount_mxn}} MXN

Su pedido se confirmará automáticamente al recibir el pago. No es necesario enviarnos comprobante.
```

**Variables:**
| Variable | Type | Example |
|----------|------|---------|
| `customer_name` | string | `"Juan García"` |
| `order_id` | string | Last 8 chars of UUID |
| `clabe` | string | `"646180123456789012"` |
| `amount_mxn` | string | `"350.00"` |

---

### Template: `payment_pending_oxxo`

**Trigger:** OXXO order created → sent to **customer**
**Language:** Formal (usted)

```
Hola, {{customer_name}}. Pague su pedido #{{order_id}} en cualquier tienda OXXO.

*Referencia:* {{oxxo_reference}}
*Monto:* ${{amount_mxn}} MXN
*Válido hasta:* {{expiry_date}}

Presente este número en caja. Una vez realizado el pago, recibirá confirmación automática.
```

**Variables:**
| Variable | Type | Example |
|----------|------|---------|
| `customer_name` | string | `"Juan García"` |
| `order_id` | string | Last 8 chars |
| `oxxo_reference` | string | `"1234567890123456"` (16 digits) |
| `amount_mxn` | string | `"350.00"` |
| `expiry_date` | string | `"jueves 27 de marzo de 2026, 11:59 PM"` (es-MX locale, America/Mexico_City tz) |

---

### Template: `order_confirmed`

**Trigger:** Payment approved (MP webhook or admin manual confirm) → sent to **customer**
**Language:** Formal (usted)

```
✅ ¡Pedido confirmado!

Hola, {{customer_name}}. Su pedido #{{order_id}} ha sido confirmado y está en preparación.

*Tiempo estimado:* {{eta_minutes}} minutos
*Total cobrado:* ${{total_mxn}} MXN

¡Gracias por su compra en {{business_name}}!
```

**Variables:**
| Variable | Type | Example |
|----------|------|---------|
| `customer_name` | string | |
| `order_id` | string | |
| `eta_minutes` | string | `"25"` |
| `total_mxn` | string | `"350.00"` |
| `business_name` | string | From `tenants.name` |

---

### Template: `order_ready`

**Trigger:** Kitchen marks order status as `ready` → sent to **customer**
**Language:** Informal (tú — for pickup notification warmth)

```
🎉 ¡Tu pedido está listo!

{{customer_name}}, tu pedido #{{order_id}} está listo para recoger en:

📍 {{location_name}}
{{#if location_address}}{{location_address}}{{/if}}

¡Te esperamos!
```

**Variables:**
| Variable | Type | Example |
|----------|------|---------|
| `customer_name` | string | |
| `order_id` | string | |
| `location_name` | string | `"Sucursal Centro"` |
| `location_address` | string | Optional |

---

## Rate Limiting Strategy

| Plan | Limit | Handling |
|------|-------|----------|
| Trial | 1 req/min, 50/day | Block with error in dev |
| Paid | 256 req/min | Queue if > 250 in-flight |
| Account Protection | 1 req/5 sec | Respect automatically |

**Implementation** in `wasender/client.ts`:
```typescript
async function sendWithRetry(message: WasenderMessage, apiKey: string): Promise<WasenderSuccessResponse> {
  const response = await fetch('https://www.wasenderapi.com/api/send-message', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(message),
  });

  if (response.status === 429) {
    // Rate limited — wait 1 second and retry once
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const retry = await fetch('https://www.wasenderapi.com/api/send-message', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
    if (!retry.ok) {
      const err = await retry.json() as WasenderErrorResponse;
      throw new Error(`Wasender retry failed: ${err.error} (status ${retry.status})`);
    }
    return retry.json() as Promise<WasenderSuccessResponse>;
  }

  if (!response.ok) {
    const err = await response.json() as WasenderErrorResponse;
    throw new Error(`Wasender send failed: ${err.error} (status ${response.status})`);
  }

  return response.json() as Promise<WasenderSuccessResponse>;
}
```

---

## Webhook Registration

Configure per Wasender session (per location):

```typescript
// PUT /api/whatsapp-sessions/{session_id}
{
  "webhook_url": "https://[project].supabase.co/functions/v1/wasender-webhook",
  "webhook_secret": "RANDOM_32_CHAR_HEX",
  "webhook_events": ["message-receipt.update", "messages.received"]
}
```

**Incoming webhook verification header:** `X-Webhook-Signature`

**Delivery receipt payload:**
```typescript
{
  event: 'message-receipt.update',
  data: {
    messages: {
      key: { id: string, remoteJid: string, fromMe: boolean },
      messageBody: {
        status: 'sent' | 'delivered' | 'read',
        timestamp: number,
      }
    }
  }
}
```

---

## Phone Number Formatting

Mexico requires `521XXXXXXXXXX` format for Wasender (not `+521...`):

```typescript
function formatMexicanPhone(phone: string): string {
  // Remove all non-digits
  const digits = phone.replace(/\D/g, '');
  
  // Handle various input formats
  if (digits.startsWith('521') && digits.length === 13) return digits;  // Already correct
  if (digits.startsWith('52') && digits.length === 12) return `521${digits.slice(2)}`; // Missing "1"
  if (digits.startsWith('1') && digits.length === 11) return `52${digits}`;  // US format
  if (digits.length === 10) return `521${digits}`;  // Local Mexican number
  
  throw new Error(`Invalid Mexican phone number: ${phone}`);
}
```
