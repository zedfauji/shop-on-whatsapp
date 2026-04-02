import { test, expect } from '@playwright/test';
import { setupMercadoPagoMock } from './helpers/mockMercadoPago';
import { setupWasenderEdgeMock } from './helpers/mockWasender';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? '';

test.describe('Checkout — Pago SPEI', () => {
  test('flujo completo: producto → checkout → confirmación SPEI con CLABE', async ({ page }) => {
    await setupMercadoPagoMock(page, { type: 'spei' });
    const wasenderMessages = await setupWasenderEdgeMock(page, SUPABASE_URL);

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
    await page.getByLabel(/nombre/i).fill('Carlos Ramírez');
    await page.getByLabel(/teléfono/i).fill('+5215598765432');
    await page.getByRole('button', { name: /continuar/i }).click();

    await page.getByText('SPEI').click();
    await page.getByRole('button', { name: /realizar pedido/i }).click();

    // Verificar CLABE en pantalla
    await expect(page.getByText(/instrucciones spei/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/CLABE/i)).toBeVisible();
    await expect(page.getByText(/STP/i)).toBeVisible();

    // Verificar botón WhatsApp
    await expect(page.getByRole('link', { name: /whatsapp/i })).toBeVisible();

    if (SUPABASE_URL && wasenderMessages.length > 0) {
      const templates = wasenderMessages.map(m => m.template);
      expect(templates).toContain('payment_pending_spei');
    }
  });
});
