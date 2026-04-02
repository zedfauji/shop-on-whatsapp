import { test, expect } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';

test.describe('Checkout — Pago en Efectivo', () => {
  test('flujo efectivo: sin llamada a Mercado Pago, confirmación inmediata', async ({ page }) => {
    // Track MP API calls — should be 0
    let mpApiCallCount = 0;
    await page.route('https://api.mercadopago.com/**', async route => {
      mpApiCallCount++;
      await route.abort();
    });

    await page.goto(`${BASE}/demo`);

    const firstProduct = page.locator('[data-testid="product-card"]').or(page.locator('.product-card')).first();
    await firstProduct.locator('button').click();

    const requiredModifier = page.locator('input[type="radio"]').first();
    if (await requiredModifier.isVisible({ timeout: 2000 }).catch(() => false)) {
      await requiredModifier.check();
    }

    await page.getByRole('button', { name: /agregar al carrito/i }).click();
    await page.getByRole('button', { name: /carrito|cart/i }).first().click();
    await page.getByRole('button', { name: /continuar/i }).click();

    await page.waitForURL(/checkout/, { timeout: 5000 });
    await page.getByLabel(/nombre/i).fill('Luis Torres');
    await page.getByLabel(/teléfono/i).fill('+5215544332211');
    await page.getByRole('button', { name: /continuar/i }).click();

    // Seleccionar efectivo (primer opción por defecto o click)
    await page.getByText('Efectivo').click();
    await page.getByRole('button', { name: /realizar pedido/i }).click();

    // Verificar confirmación sin instrucciones de pago
    await expect(page.getByText(/pedido recibido/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/nuestro equipo lo atenderá/i)).toBeVisible();

    // Verificar que MP NO fue llamado
    expect(mpApiCallCount).toBe(0);

    // Verificar botón WhatsApp
    await expect(page.getByRole('link', { name: /whatsapp/i })).toBeVisible();
  });
});
