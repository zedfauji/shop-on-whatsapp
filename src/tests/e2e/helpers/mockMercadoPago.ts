import type { Page, Route } from '@playwright/test';

const MP_API = 'https://api.mercadopago.com/v1/payments';

export interface MockPaymentOptions {
  type: 'spei' | 'oxxo';
  paymentId?: string;
}

export async function setupMercadoPagoMock(page: Page, opts: MockPaymentOptions): Promise<void> {
  const paymentId = opts.paymentId ?? Math.floor(Math.random() * 1_000_000);

  await page.route(MP_API, async (route: Route) => {
    if (opts.type === 'spei') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: paymentId,
          status: 'pending',
          transaction_details: {
            bank_transfer_id: '646180111812345678',
            financial_institution: 'STP',
            external_resource_url: 'https://www.mercadopago.com.mx/sandbox/payments/spei/helper',
          },
        }),
      });
    } else {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: paymentId,
          status: 'pending',
          barcode: { content: '1234567890123456' },
          date_of_expiration: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          transaction_details: {
            external_resource_url: 'https://www.mercadopago.com.mx/sandbox/payments/oxxo/helper',
          },
        }),
      });
    }
  });
}
