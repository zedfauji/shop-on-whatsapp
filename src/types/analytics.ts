// ============================================================
// Tipos de Analytics — WhatsApp POS (Mercado Mexicano)
// ============================================================

export interface DailyMetric {
  date: string;
  count: number;
  revenue_mxn: number;
}

export interface TopProduct {
  product_name: string;
  total_quantity: number;
  total_revenue_mxn: number;
}

export interface KPIData {
  orders_today: number;
  revenue_today_mxn: number;
  avg_ticket_mxn: number;
  pending_orders: number;
}

export type DateRange = 'today' | 'week' | 'month' | 'custom';
