import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { KPIData, DailyMetric, TopProduct, DateRange } from '../types/analytics';

// ---------------------------------------------------------------------------
// Date helpers (Mexico City timezone)
// ---------------------------------------------------------------------------

const TZ = 'America/Mexico_City';

function toMexicoISODate(date: Date): string {
  return date.toLocaleDateString('sv-SE', { timeZone: TZ });
}

function getDateBounds(range: DateRange, customStart?: string, customEnd?: string): { start: string; end: string } {
  const now = new Date();

  if (range === 'today') {
    const today = toMexicoISODate(now);
    return { start: today, end: today };
  }

  if (range === 'week') {
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 6);
    return { start: toMexicoISODate(weekAgo), end: toMexicoISODate(now) };
  }

  if (range === 'month') {
    const monthAgo = new Date(now);
    monthAgo.setDate(monthAgo.getDate() - 29);
    return { start: toMexicoISODate(monthAgo), end: toMexicoISODate(now) };
  }

  // custom
  const today = toMexicoISODate(now);
  return {
    start: customStart ?? today,
    end: customEnd ?? today,
  };
}

// ---------------------------------------------------------------------------
// Fetchers
// ---------------------------------------------------------------------------

async function fetchKPI(tenantId: string): Promise<KPIData> {
  const now = new Date();
  const todayMx = toMexicoISODate(now);

  // today start/end in UTC (Supabase stores timestamps as UTC)
  const startOfTodayMx = new Date(`${todayMx}T00:00:00`);
  const endOfTodayMx = new Date(`${todayMx}T23:59:59.999`);

  // Convert Mexico City midnight to UTC
  const mxOffset = getTimezoneOffsetMs(TZ, startOfTodayMx);
  const startUtc = new Date(startOfTodayMx.getTime() - mxOffset).toISOString();
  const endUtc = new Date(endOfTodayMx.getTime() - mxOffset).toISOString();

  const { data: todayOrders, error: todayError } = await supabase
    .from('orders')
    .select('id, total_mxn, status')
    .eq('tenant_id', tenantId)
    .gte('created_at', startUtc)
    .lte('created_at', endUtc)
    .neq('status', 'cancelled');

  if (todayError) {
    throw new Error(`Error al cargar KPIs: ${todayError.message}`);
  }

  const orders = todayOrders ?? [];
  const orders_today = orders.length;
  const revenue_today_mxn = orders.reduce((sum, o) => sum + (o.total_mxn as number), 0);
  const avg_ticket_mxn = orders_today > 0 ? revenue_today_mxn / orders_today : 0;

  const { count: pendingCount, error: pendingError } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'pending');

  if (pendingError) {
    throw new Error(`Error al cargar pedidos pendientes: ${pendingError.message}`);
  }

  return {
    orders_today,
    revenue_today_mxn,
    avg_ticket_mxn,
    pending_orders: pendingCount ?? 0,
  };
}

async function fetchDailyMetrics(
  tenantId: string,
  dateRange: DateRange,
  customStart?: string,
  customEnd?: string
): Promise<DailyMetric[]> {
  const { start, end } = getDateBounds(dateRange, customStart, customEnd);

  // Build UTC bounds
  const startUtc = localMexicoDateToUtcIso(start, 'start');
  const endUtc = localMexicoDateToUtcIso(end, 'end');

  const { data, error } = await supabase
    .from('orders')
    .select('created_at, total_mxn')
    .eq('tenant_id', tenantId)
    .neq('status', 'cancelled')
    .gte('created_at', startUtc)
    .lte('created_at', endUtc)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Error al cargar métricas diarias: ${error.message}`);
  }

  // Group by Mexico City date in JS (mirrors AT TIME ZONE 'America/Mexico_City')
  const grouped = new Map<string, { count: number; revenue_mxn: number }>();

  for (const row of data ?? []) {
    const createdAt = new Date(row.created_at as string);
    const dateKey = toMexicoISODate(createdAt);
    const existing = grouped.get(dateKey) ?? { count: 0, revenue_mxn: 0 };
    existing.count += 1;
    existing.revenue_mxn += row.total_mxn as number;
    grouped.set(dateKey, existing);
  }

  // Fill missing dates with zeros
  const result: DailyMetric[] = [];
  const cursor = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);

  while (cursor <= endDate) {
    const dateKey = cursor.toISOString().slice(0, 10);
    const entry = grouped.get(dateKey) ?? { count: 0, revenue_mxn: 0 };
    result.push({ date: dateKey, count: entry.count, revenue_mxn: entry.revenue_mxn });
    cursor.setDate(cursor.getDate() + 1);
  }

  return result;
}

async function fetchTopProducts(
  tenantId: string,
  dateRange: DateRange,
  customStart?: string,
  customEnd?: string
): Promise<TopProduct[]> {
  const { start, end } = getDateBounds(dateRange, customStart, customEnd);
  const startUtc = localMexicoDateToUtcIso(start, 'start');
  const endUtc = localMexicoDateToUtcIso(end, 'end');

  // Fetch order items joined through orders for tenant + date scope
  const { data, error } = await supabase
    .from('order_items')
    .select(`
      product_name,
      quantity,
      unit_price_mxn,
      orders!inner ( tenant_id, created_at, status )
    `)
    .eq('orders.tenant_id', tenantId)
    .neq('orders.status', 'cancelled')
    .gte('orders.created_at', startUtc)
    .lte('orders.created_at', endUtc);

  if (error) {
    throw new Error(`Error al cargar productos más vendidos: ${error.message}`);
  }

  // Aggregate by product name
  const aggregated = new Map<string, { total_quantity: number; total_revenue_mxn: number }>();

  for (const row of data ?? []) {
    const name = row.product_name as string;
    const qty = row.quantity as number;
    const price = row.unit_price_mxn as number;
    const existing = aggregated.get(name) ?? { total_quantity: 0, total_revenue_mxn: 0 };
    existing.total_quantity += qty;
    existing.total_revenue_mxn += qty * price;
    aggregated.set(name, existing);
  }

  return Array.from(aggregated.entries())
    .map(([product_name, vals]) => ({
      product_name,
      total_quantity: vals.total_quantity,
      total_revenue_mxn: vals.total_revenue_mxn,
    }))
    .sort((a, b) => b.total_quantity - a.total_quantity)
    .slice(0, 10);
}

// ---------------------------------------------------------------------------
// Timezone offset helper
// ---------------------------------------------------------------------------

function getTimezoneOffsetMs(tz: string, date: Date): number {
  const utcStr = date.toLocaleString('en-US', { timeZone: 'UTC' });
  const tzStr = date.toLocaleString('en-US', { timeZone: tz });
  return new Date(utcStr).getTime() - new Date(tzStr).getTime();
}

function localMexicoDateToUtcIso(dateStr: string, edge: 'start' | 'end'): string {
  const time = edge === 'start' ? 'T00:00:00' : 'T23:59:59.999';
  const localDate = new Date(`${dateStr}${time}`);
  const offset = getTimezoneOffsetMs(TZ, localDate);
  return new Date(localDate.getTime() - offset).toISOString();
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseAnalyticsResult {
  kpi: KPIData | undefined;
  dailyMetrics: DailyMetric[];
  topProducts: TopProduct[];
  isLoading: boolean;
  error: Error | null;
  dateRange: DateRange;
  setDateRange: (range: DateRange) => void;
}

export function useAnalytics(
  tenantId: string,
  initialDateRange: DateRange = 'month',
  customStart?: string,
  customEnd?: string
): UseAnalyticsResult {
  const [dateRange, setDateRange] = useState<DateRange>(initialDateRange);

  const enabled = Boolean(tenantId);
  const STALE_TIME = 300_000; // 5 minutes

  const {
    data: kpi,
    isLoading: kpiLoading,
    error: kpiError,
  } = useQuery<KPIData, Error>({
    queryKey: ['analytics', 'kpi', tenantId],
    queryFn: () => fetchKPI(tenantId),
    enabled,
    staleTime: STALE_TIME,
  });

  const {
    data: dailyMetrics,
    isLoading: dailyLoading,
    error: dailyError,
  } = useQuery<DailyMetric[], Error>({
    queryKey: ['analytics', 'daily', tenantId, dateRange, customStart, customEnd],
    queryFn: () => fetchDailyMetrics(tenantId, dateRange, customStart, customEnd),
    enabled,
    staleTime: STALE_TIME,
  });

  const {
    data: topProducts,
    isLoading: topLoading,
    error: topError,
  } = useQuery<TopProduct[], Error>({
    queryKey: ['analytics', 'top-products', tenantId, dateRange, customStart, customEnd],
    queryFn: () => fetchTopProducts(tenantId, dateRange, customStart, customEnd),
    enabled,
    staleTime: STALE_TIME,
  });

  const isLoading = kpiLoading || dailyLoading || topLoading;
  const error = kpiError ?? dailyError ?? topError ?? null;

  return {
    kpi,
    dailyMetrics: dailyMetrics ?? [],
    topProducts: topProducts ?? [],
    isLoading,
    error,
    dateRange,
    setDateRange,
  };
}
