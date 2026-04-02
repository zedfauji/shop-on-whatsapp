import { Page, Route } from '@playwright/test';

export async function mockCheckoutPro(page: Page): Promise<void> {
  // Intercept the mp-checkout-pro edge function call
  await page.route('**/functions/v1/mp-checkout-pro', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        preference_id: 'TEST_PREF_123',
        init_point: 'https://www.mercadopago.com.mx/checkout/v1/redirect?pref_id=TEST_PREF_123',
      }),
    });
  });
}

export async function mockCheckoutProError(page: Page): Promise<void> {
  await page.route('**/functions/v1/mp-checkout-pro', async (route: Route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'mp_error' }),
    });
  });
}
