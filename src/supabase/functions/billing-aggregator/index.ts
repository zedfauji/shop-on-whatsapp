/**
 * billing-aggregator — Supabase Edge Function (Deno)
 *
 * POST /functions/v1/billing-aggregator
 *
 * Scheduled cron job (runs at 00:00 on the 1st of every month).
 * Aggregates the previous month's usage from `tenant_monthly_usage` and
 * upserts a draft invoice row into `invoices` for every active tenant.
 *
 * Auth: Must be called with the Supabase SERVICE_ROLE_KEY so that it can
 *   bypass RLS and read cross-tenant data.
 *   `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`
 *
 * Responses:
 *   200 { processed, skipped, billingMonth }  — run completed
 *   401 { error: "Unauthorized" }             — missing / wrong service key
 *   500 { error: string }                     — unexpected runtime error
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7';

// =============================================================================
// Types
// =============================================================================

interface TenantRow {
  id: string;
  plan_tier: string;
}

interface UsageRow {
  tenant_id: string;
  billing_month: string;   // ISO timestamptz — start of month from DATE_TRUNC
  whatsapp_messages: number;
  orders_processed: number;
}

interface InvoiceAmounts {
  base: number;
  overage: number;
  total: number;
}

interface AggregatorResult {
  processed: number;
  skipped: number;
  billingMonth: string;
}

// =============================================================================
// Pure billing calculation — exported for unit testing
// =============================================================================

/**
 * Computes the monthly invoice amounts for a tenant.
 *
 * Plan base prices (MXN):
 *   starter     299
 *   growth      599
 *   enterprise  999
 *   (any other) 299  — fallback to starter
 *
 * Overage rules:
 *   Orders   > 100  → MXN $1.00 per additional order
 *   WhatsApp > 500  → MXN $0.50 per additional message
 */
export function computeInvoiceAmount(
  whatsappCount: number,
  orderCount: number,
  planTier: string,
): InvoiceAmounts {
  const BASE_PRICES: Record<string, number> = {
    starter: 299,
    growth: 599,
    professional: 799,
    enterprise: 999,
  };

  const base = BASE_PRICES[planTier] ?? 299;
  const orderOverage = Math.max(0, orderCount - 100) * 1;
  const whatsappOverage = Math.max(0, whatsappCount - 500) * 0.5;
  const overage = orderOverage + whatsappOverage;

  return { base, overage, total: base + overage };
}

// =============================================================================
// Environment helpers
// =============================================================================

function requireEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

// =============================================================================
// Auth guard — only service-role callers may trigger aggregation
// =============================================================================

function verifyServiceRoleAuth(req: Request, serviceRoleKey: string): void {
  const authHeader = req.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';

  if (!token || token !== serviceRoleKey) {
    throw new Response(
      JSON.stringify({ error: 'Unauthorized' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } },
    );
  }
}

// =============================================================================
// Date helpers
// =============================================================================

/**
 * Returns metadata describing the previous calendar month.
 *
 * Example (called in February 2026):
 *   billingMonth → "2026-01"
 *   periodStart  → "2026-01-01T00:00:00.000Z"
 *   periodEnd    → "2026-01-31T23:59:59.000Z"
 */
function previousMonthRange(): {
  billingMonth: string;
  periodStart: string;
  periodEnd: string;
} {
  const now = new Date();
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  const billingMonth = prevMonth.toISOString().slice(0, 7); // "YYYY-MM"

  const periodStart = new Date(
    prevMonth.getFullYear(),
    prevMonth.getMonth(),
    1,
  ).toISOString();

  const periodEnd = new Date(
    prevMonth.getFullYear(),
    prevMonth.getMonth() + 1,
    0,       // day 0 of next month = last day of prevMonth
    23, 59, 59,
  ).toISOString();

  return { billingMonth, periodStart, periodEnd };
}

// =============================================================================
// Entry point
// =============================================================================

Deno.serve(async (req: Request): Promise<Response> => {
  try {
    // -------------------------------------------------------------------------
    // 1. Auth check
    // -------------------------------------------------------------------------
    const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    verifyServiceRoleAuth(req, serviceRoleKey);

    // -------------------------------------------------------------------------
    // 2. Build Supabase admin client (bypasses RLS)
    // -------------------------------------------------------------------------
    const supabaseUrl = requireEnv('SUPABASE_URL');
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false },
    });

    // -------------------------------------------------------------------------
    // 3. Determine billing period
    // -------------------------------------------------------------------------
    const { billingMonth, periodStart, periodEnd } = previousMonthRange();

    // -------------------------------------------------------------------------
    // 4. Fetch all active tenant plans
    // -------------------------------------------------------------------------
    const { data: tenants, error: tenantsError } = await supabase
      .from('tenants')
      .select('id, plan_tier')
      .eq('is_active', true);

    if (tenantsError) {
      throw new Error(`Failed to fetch tenants: ${tenantsError.message}`);
    }

    const tenantMap = new Map<string, string>(
      (tenants as TenantRow[]).map((t) => [t.id, t.plan_tier]),
    );

    // -------------------------------------------------------------------------
    // 5. Fetch usage for the previous month
    //    tenant_monthly_usage.billing_month is the truncated month timestamp.
    //    We match rows where billing_month >= periodStart AND < periodEnd.
    // -------------------------------------------------------------------------
    const { data: usageRows, error: usageError } = await supabase
      .from('tenant_monthly_usage')
      .select('tenant_id, billing_month, whatsapp_messages, orders_processed')
      .gte('billing_month', periodStart)
      .lt('billing_month', periodEnd);

    if (usageError) {
      throw new Error(`Failed to fetch usage data: ${usageError.message}`);
    }

    // -------------------------------------------------------------------------
    // 6. Build invoice rows and insert (idempotent via ON CONFLICT DO NOTHING)
    // -------------------------------------------------------------------------
    let processed = 0;
    let skipped = 0;

    for (const row of (usageRows as UsageRow[])) {
      const planTier = tenantMap.get(row.tenant_id) ?? 'starter';
      const whatsappCount = Number(row.whatsapp_messages ?? 0);
      const orderCount = Number(row.orders_processed ?? 0);

      const { base, overage, total } = computeInvoiceAmount(
        whatsappCount,
        orderCount,
        planTier,
      );

      const { error: insertError } = await supabase
        .from('invoices')
        .insert({
          tenant_id: row.tenant_id,
          period_start: periodStart,
          period_end: periodEnd,
          whatsapp_count: whatsappCount,
          order_count: orderCount,
          base_amount_mxn: base,
          overage_amount_mxn: overage,
          amount_mxn: total,
          status: 'draft',
          billing_month: billingMonth,
        })
        // Idempotency: if this tenant-month invoice already exists, skip it.
        .onConflict('tenant_id, billing_month')
        .ignoreDuplicates();

      if (insertError) {
        // Log but do not abort — attempt remaining tenants
        console.error(
          `[billing-aggregator] Insert failed for tenant ${row.tenant_id}:`,
          insertError.message,
        );
        skipped++;
      } else {
        processed++;
      }
    }

    // -------------------------------------------------------------------------
    // 7. Return summary
    // -------------------------------------------------------------------------
    const result: AggregatorResult = { processed, skipped, billingMonth };

    console.log(
      `[billing-aggregator] Done — month=${billingMonth} processed=${processed} skipped=${skipped}`,
    );

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    // Re-throw Response objects thrown by the auth guard directly
    if (err instanceof Response) {
      return err;
    }

    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[billing-aggregator] Fatal error:', message);

    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
});
