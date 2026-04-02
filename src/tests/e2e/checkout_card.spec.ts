/**
 * E2E tests for the card payment (Checkout Pro) flow.
 *
 * TICKET: GAMMA-02-002
 *
 * These tests mock both the create-order and mp-checkout-pro edge functions
 * so no real backend is required. The suite covers:
 *  - TC-001: Desktop — card payment shows Checkout Pro redirect affordance
 *  - TC-002: Error path — create-order 500 shows retry button
 *  - TC-003: Mobile (Pixel 5) — card payment flow works at 393 × 851
 */

import { test, expect, type Page } from '@playwright/test';
import { mockCheckoutPro } from './helpers/mockCheckoutPro';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';

/** Shared card order response returned by the mocked create-order function. */
const CARD_ORDER_RESPONSE = {
  order_id: 'uuid-card-001',
  order_number: 'ORD-001',
  total_mxn: 299.00,
  payment_method: 'card',
  preference_id: 'TEST_PREF_123',
  init_point: 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=TEST_PREF_123',
} as const;

/**
 * Fills the customer details form and advances to the payment step.
 *
 * The form requires: nombre, teléfono (E.164 MX format), and optionally
 * email + dirección. Phone must match /^\+52\d{10}$/.
 */
async function fillCustomerDetails(page: Page): Promise<void> {
  await page.getByLabel(/nombre/i).fill('Ana López');
  await page.getByLabel(/teléfono/i).fill('+5215512345678');
  await page.getByLabel(/correo/i).fill('ana@test.mx');
  await page.getByLabel(/dirección/i).fill('Calle Test 123');
  await page.getByRole('button', { name: /continuar/i }).click();
}

// =============================================================================
// TC-001: Desktop — card payment shows Checkout Pro redirect button
// =============================================================================

test.describe('Checkout — Pago con Tarjeta (Checkout Pro)', () => {
  test('card payment shows Checkout Pro redirect button', async ({ page }) => {
    // Mock the Checkout Pro edge function (called internally by create-order)
    await mockCheckoutPro(page);

    // Mock create-order to return a card response with init_point
    await page.route('**/functions/v1/create-order', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(CARD_ORDER_RESPONSE),
      });
    });

    await page.goto(`${BASE}/demo/checkout`);

    // Fill customer details and advance to payment step
    await fillCustomerDetails(page);

    // Select Tarjeta payment option (added as part of the card feature)
    await page.getByText(/tarjeta/i).click();

    // Submit the order
    await page.getByRole('button', { name: /realizar pedido/i }).click();

    // After order creation the app should show either:
    //   (a) a link/button to Mercado Pago with the init_point URL, or
    //   (b) a "Pagar con Mercado Pago" affordance
    // We check for either the link href containing the pref_id, or the button text.
    const mpLink = page
      .getByRole('link', { name: /pagar con mercado pago/i })
      .or(page.locator(`a[href*="TEST_PREF_123"]`))
      .or(page.getByRole('button', { name: /pagar con mercado pago/i }));

    await expect(mpLink.first()).toBeVisible({ timeout: 10_000 });
  });

  // ===========================================================================
  // TC-002: Error path — create-order 500 shows retry button
  // ===========================================================================

  test('card payment error shows retry button', async ({ page }) => {
    await mockCheckoutPro(page);

    // Mock create-order to return a 500 error
    await page.route('**/functions/v1/create-order', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Error al procesar el pedido' }),
      });
    });

    await page.goto(`${BASE}/demo/checkout`);

    await fillCustomerDetails(page);

    // Select Tarjeta (if present) or default to whatever is selected
    const tarjetaOption = page.getByText(/tarjeta/i);
    if (await tarjetaOption.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await tarjetaOption.click();
    }

    await page.getByRole('button', { name: /realizar pedido/i }).click();

    // The error screen renders an "Intentar de nuevo" button (see CheckoutPage.tsx)
    await expect(
      page.getByRole('button', { name: /intentar de nuevo/i }),
    ).toBeVisible({ timeout: 10_000 });

    // The error heading should also be visible
    await expect(page.getByText(/error al procesar/i)).toBeVisible();
  });

  // ===========================================================================
  // TC-003: Mobile (Pixel 5) — card payment flow works at 393 × 851
  // ===========================================================================

  test('mobile card payment flow works on Pixel 5', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 393, height: 851 },
    });
    const page = await context.newPage();

    try {
      await mockCheckoutPro(page);

      await page.route('**/functions/v1/create-order', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(CARD_ORDER_RESPONSE),
        });
      });

      await page.goto(`${BASE}/demo/checkout`);

      await fillCustomerDetails(page);

      await page.getByText(/tarjeta/i).click();

      await page.getByRole('button', { name: /realizar pedido/i }).click();

      // Same assertion as TC-001 — the init_point link must be reachable on mobile
      const mpLink = page
        .getByRole('link', { name: /pagar con mercado pago/i })
        .or(page.locator(`a[href*="TEST_PREF_123"]`))
        .or(page.getByRole('button', { name: /pagar con mercado pago/i }));

      await expect(mpLink.first()).toBeVisible({ timeout: 10_000 });
    } finally {
      await context.close();
    }
  });
});
