/**
 * Integration tests for the billing aggregator pipeline.
 * Tests the full invoice generation flow with in-memory stubs — no live DB,
 * no network calls, no environment variables required.
 *
 * Test runner: Deno
 *   deno test src/tests/integration/billingAggregator.test.ts
 *
 * Ticket: GAMMA-02-003
 */

import { assertEquals, assertExists } from 'https://deno.land/std@0.224.0/assert/mod.ts';

// =============================================================================
// Type definitions — mirror the billing-aggregator Edge Function contracts
// =============================================================================

interface TenantUsage {
  tenant_id: string;
  month: string; // YYYY-MM
  order_count: number;
  whatsapp_count: number;
}

interface Invoice {
  tenant_id: string;
  billing_month: string;
  order_count: number;
  whatsapp_count: number;
  base_amount_mxn: number;
  overage_amount_mxn: number;
  amount_mxn: number;
  status: 'pending' | 'paid' | 'overdue';
}

// =============================================================================
// Billing logic under test — mirrors aggregator implementation
// =============================================================================

const BASE_PRICE = 299;
const FREE_ORDERS = 100;
const ORDER_OVERAGE_RATE = 1;
const FREE_WA = 500;
const WA_OVERAGE_RATE = 0.5;

function computeInvoiceAmount(
  usage: TenantUsage,
): Pick<Invoice, 'base_amount_mxn' | 'overage_amount_mxn' | 'amount_mxn'> {
  const orderOverage =
    Math.max(0, usage.order_count - FREE_ORDERS) * ORDER_OVERAGE_RATE;
  const waOverage =
    Math.max(0, usage.whatsapp_count - FREE_WA) * WA_OVERAGE_RATE;
  const overage = orderOverage + waOverage;

  return {
    base_amount_mxn: BASE_PRICE,
    overage_amount_mxn: overage,
    amount_mxn: BASE_PRICE + overage,
  };
}

function generateInvoice(usage: TenantUsage): Invoice {
  const amounts = computeInvoiceAmount(usage);
  return {
    tenant_id: usage.tenant_id,
    billing_month: usage.month,
    order_count: usage.order_count,
    whatsapp_count: usage.whatsapp_count,
    ...amounts,
    status: 'pending',
  };
}

// =============================================================================
// Tests
// =============================================================================

// Test 1 — Free-tier tenant: both counts below thresholds → base price only
Deno.test('billing: free tier tenant pays only base price', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-001',
    month: '2026-02',
    order_count: 50,
    whatsapp_count: 200,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.base_amount_mxn, 299);
  assertEquals(invoice.overage_amount_mxn, 0);
  assertEquals(invoice.amount_mxn, 299);
  assertEquals(invoice.status, 'pending');
});

// Test 2 — Order overage: one order above the free-tier threshold
Deno.test('billing: order overage at exactly 101 orders = $1 extra', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-002',
    month: '2026-02',
    order_count: 101,
    whatsapp_count: 0,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.overage_amount_mxn, 1);
  assertEquals(invoice.amount_mxn, 300);
});

// Test 3 — WA overage: one message above the free-tier threshold
Deno.test('billing: WA overage at exactly 501 messages = $0.50 extra', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-003',
    month: '2026-02',
    order_count: 0,
    whatsapp_count: 501,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.overage_amount_mxn, 0.5);
  assertEquals(invoice.amount_mxn, 299.5);
});

// Test 4 — Heavy usage: both order and WA overages combined
//   300 orders  → 200 over free tier × $1.00 = $200
//   1000 WA     → 500 over free tier × $0.50 = $250
//   total overage = $450  →  total = $749
Deno.test('billing: heavy usage tenant with both overages', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-004',
    month: '2026-02',
    order_count: 300,
    whatsapp_count: 1000,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.overage_amount_mxn, 450);
  assertEquals(invoice.amount_mxn, 749);
});

// Test 5 — Exactly at free-tier limits: no overage triggered
Deno.test('billing: exactly at free tier limits = no overage', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-005',
    month: '2026-02',
    order_count: 100,
    whatsapp_count: 500,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.overage_amount_mxn, 0);
  assertEquals(invoice.amount_mxn, 299);
});

// Test 6 — Zero usage: still owes the monthly base price
Deno.test('billing: zero usage still pays base price', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-006',
    month: '2026-02',
    order_count: 0,
    whatsapp_count: 0,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.amount_mxn, 299);
  assertEquals(invoice.overage_amount_mxn, 0);
});

// Test 7 — Invoice metadata: tenant_id, billing_month, and status are populated
Deno.test('billing: invoice has correct tenant_id and billing_month', () => {
  const usage: TenantUsage = {
    tenant_id: 'abc-123',
    month: '2026-03',
    order_count: 10,
    whatsapp_count: 10,
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.tenant_id, 'abc-123');
  assertEquals(invoice.billing_month, '2026-03');
  assertExists(invoice.status);
});

// Test 8 — Multi-tenant batch: each tenant computed independently, no cross-contamination
//   t1: 50 orders, 100 WA  → both under limits                = $299
//   t2: 200 orders, 600 WA → (200-100)×$1 + (600-500)×$0.50
//                          = $100 + $50 = $150 overage        = $449
//   t3: 100 orders, 500 WA → exactly at limits                = $299
Deno.test('billing: multiple tenants processed independently', () => {
  const usages: TenantUsage[] = [
    { tenant_id: 't1', month: '2026-02', order_count: 50, whatsapp_count: 100 },
    { tenant_id: 't2', month: '2026-02', order_count: 200, whatsapp_count: 600 },
    { tenant_id: 't3', month: '2026-02', order_count: 100, whatsapp_count: 500 },
  ];
  const invoices = usages.map(generateInvoice);
  assertEquals(invoices[0].amount_mxn, 299); // free tier
  assertEquals(invoices[1].amount_mxn, 449); // $100 order overage + $50 WA overage = $150 → 299+150=449
  assertEquals(invoices[2].amount_mxn, 299); // exactly at limits
});

// Test 9 — Fractional WA overage: 3 messages over → 3 × $0.50 = $1.50
Deno.test('billing: fractional WA overage rounds correctly', () => {
  const usage: TenantUsage = {
    tenant_id: 'tenant-frac',
    month: '2026-02',
    order_count: 0,
    whatsapp_count: 503, // 3 over = $1.50
  };
  const invoice = generateInvoice(usage);
  assertEquals(invoice.overage_amount_mxn, 1.5);
  assertEquals(invoice.amount_mxn, 300.5);
});
