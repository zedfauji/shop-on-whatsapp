/**
 * Unit tests for the billing calculation logic in the billing-aggregator
 * Edge Function.
 *
 * Test runner: Deno
 *   deno test src/tests/unit/billingCalculator.test.ts
 *
 * These tests exercise `computeInvoiceAmount` in isolation — no network calls,
 * no Supabase client, no environment variables required.
 */

import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { computeInvoiceAmount } from '../../supabase/functions/billing-aggregator/index.ts';

// =============================================================================
// Helper
// =============================================================================

/**
 * Rounds a number to two decimal places to avoid floating-point noise in
 * assertions involving $0.50-increment overage amounts.
 */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

// =============================================================================
// Starter plan tests
// =============================================================================

Deno.test('computeInvoiceAmount — 0 usage, starter plan → base price only (299)', () => {
  const result = computeInvoiceAmount(0, 0, 'starter');

  assertEquals(result.base, 299);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 299);
});

Deno.test('computeInvoiceAmount — exactly 100 orders, 0 WhatsApp → no overage', () => {
  const result = computeInvoiceAmount(0, 100, 'starter');

  assertEquals(result.base, 299);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 299);
});

Deno.test('computeInvoiceAmount — 101 orders → $1 order overage', () => {
  const result = computeInvoiceAmount(0, 101, 'starter');

  assertEquals(result.base, 299);
  assertEquals(round2(result.overage), 1);
  assertEquals(round2(result.total), 300);
});

Deno.test('computeInvoiceAmount — exactly 500 WhatsApp messages → no overage', () => {
  const result = computeInvoiceAmount(500, 0, 'starter');

  assertEquals(result.base, 299);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 299);
});

Deno.test('computeInvoiceAmount — 501 WhatsApp messages → $0.50 WhatsApp overage', () => {
  const result = computeInvoiceAmount(501, 0, 'starter');

  assertEquals(result.base, 299);
  assertEquals(round2(result.overage), 0.5);
  assertEquals(round2(result.total), 299.5);
});

// =============================================================================
// Growth plan tests
// =============================================================================

Deno.test('computeInvoiceAmount — 0 usage, growth plan → base price 599', () => {
  const result = computeInvoiceAmount(0, 0, 'growth');

  assertEquals(result.base, 599);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 599);
});

Deno.test('computeInvoiceAmount — growth plan with order and WhatsApp overages', () => {
  // 110 orders  → 10 × $1    = $10 overage
  // 600 messages → 100 × $0.5 = $50 overage
  const result = computeInvoiceAmount(600, 110, 'growth');

  assertEquals(result.base, 599);
  assertEquals(round2(result.overage), 60);
  assertEquals(round2(result.total), 659);
});

// =============================================================================
// Enterprise plan tests
// =============================================================================

Deno.test('computeInvoiceAmount — 0 usage, enterprise plan → base price 999', () => {
  const result = computeInvoiceAmount(0, 0, 'enterprise');

  assertEquals(result.base, 999);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 999);
});

// =============================================================================
// Unknown plan tier falls back to starter
// =============================================================================

Deno.test('computeInvoiceAmount — unknown plan tier → falls back to starter (299)', () => {
  const result = computeInvoiceAmount(0, 0, 'legacy_plan');

  assertEquals(result.base, 299);
  assertEquals(result.overage, 0);
  assertEquals(result.total, 299);
});

// =============================================================================
// Combined overage edge cases
// =============================================================================

Deno.test('computeInvoiceAmount — both thresholds exceeded simultaneously', () => {
  // 550 messages → 50 × $0.50 = $25 overage
  // 150 orders   → 50 × $1    = $50 overage
  // total overage = $75
  const result = computeInvoiceAmount(550, 150, 'starter');

  assertEquals(result.base, 299);
  assertEquals(round2(result.overage), 75);
  assertEquals(round2(result.total), 374);
});

Deno.test('computeInvoiceAmount — zero counts never produce negative overage', () => {
  const result = computeInvoiceAmount(0, 0, 'enterprise');

  assertEquals(result.overage >= 0, true);
  assertEquals(result.total >= result.base, true);
});
