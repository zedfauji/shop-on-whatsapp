// ============================================================
// Tipos de Pedidos — WhatsApp POS (Mercado Mexicano)
// ============================================================

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus =
  | 'pending'
  | 'pending_verification'
  | 'approved'
  | 'rejected';

export type PaymentMethod = 'spei' | 'oxxo' | 'cash' | 'bank_transfer';

export type OrderFilter =
  | 'all'
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled';

export interface OrderItemModifier {
  id: string;
  modifier_name: string;
  price_delta: number;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_name: string;
  quantity: number;
  unit_price_mxn: number;
  notes?: string;
  modifiers?: OrderItemModifier[];
}

export interface Order {
  id: string;
  tenant_id: string;
  location_id: string;
  order_number: number;
  customer_name: string;
  customer_phone: string;
  customer_email?: string;
  delivery_address?: string;
  notes?: string;
  status: OrderStatus;
  payment_status: PaymentStatus;
  payment_method: PaymentMethod;
  payment_reference?: string;
  payment_proof_url?: string;
  payment_approved_at?: string;
  whatsapp_sent_at?: string;
  total_mxn: number;
  created_at: string;
  updated_at: string;
  items?: OrderItem[];
}

export interface OrderUpdatePayload {
  status?: OrderStatus;
  payment_status?: PaymentStatus;
  cancellation_reason?: string;
}

// =============================================================================
// create-order Edge Function request / response shapes
// =============================================================================

/** One line item submitted by the customer storefront. */
export interface CreateOrderItemRequest {
  /** UUID of the product in the tenant's catalog. */
  product_id: string;
  /** Number of units; must be between 1 and 99. */
  quantity: number;
  /** UUIDs of the modifier options the customer selected. */
  modifier_option_ids: string[];
  /** Optional free-text note for this specific item (e.g. "sin cebolla"). */
  notes?: string;
}

/**
 * Request body accepted by POST /functions/v1/create-order.
 *
 * This interface is kept in sync with the Zod schema in the Edge Function.
 * Client-submitted prices are intentionally absent — all pricing is computed
 * server-side from the database.
 */
export interface CreateOrderRequest {
  /** URL slug of the tenant restaurant, e.g. "tacos-el-pastor". */
  tenant_slug: string;
  /** UUID of the specific restaurant location placing the order. */
  location_id: string;
  /** Full name of the customer. */
  customer_name: string;
  /** Customer phone in E.164 format: +52 followed by 10 digits. */
  customer_phone: string;
  /** Optional customer e-mail address. */
  customer_email?: string;
  /** Optional delivery address (free text). */
  delivery_address?: string;
  /** Optional general order notes. */
  notes?: string;
  /** Payment method selected by the customer. */
  payment_method: PaymentMethod;
  /** At least one item must be present. */
  items: CreateOrderItemRequest[];
}

/**
 * Response body returned by POST /functions/v1/create-order on success (HTTP 201).
 */
export interface CreateOrderResponse {
  /** UUID of the newly created order. */
  order_id: string;
  /** Human-readable sequential order number within the tenant. */
  order_number: number;
  /** Total amount charged in MXN, computed server-side. */
  total_mxn: number;
  /** Payment method recorded on the order. */
  payment_method: PaymentMethod;
  /**
   * CLABE (SPEI) or OXXO barcode reference number.
   * Absent for cash / bank_transfer orders.
   */
  payment_reference?: string;
  /**
   * URL of the payment instruction page hosted by Mercado Pago
   * (SPEI transfer instructions or OXXO printable voucher).
   * Absent for cash / bank_transfer orders.
   */
  payment_detail_url?: string;
  /**
   * ISO-8601 datetime when the OXXO voucher expires (48 h from creation).
   * Present only for OXXO orders.
   */
  oxxo_expiry?: string;
}
