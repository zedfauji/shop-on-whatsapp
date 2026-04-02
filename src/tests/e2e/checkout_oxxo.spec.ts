import { test, expect } from '@playwright/test';
import { setupMercadoPagoMock } from './helpers/mockMercadoPago';
import { setupWasenderEdgeMock } from './helpers/mockWasender';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? '';

test.describe('Checkout — Pago OXXO', () => {
  test('flujo completo: producto → carrito → checkout → confirmación OXXO', async ({ page }) => {
    // Setup mocks
    await setupMercadoPagoMock(page, { type: 'oxxo' });
    const wasenderMessages = await setupWasenderEdgeMock(page, SUPABASE_URL);

    // 1. Navegar al storefront
    await page.goto(`${BASE}/demo`);
    await expect(page.locator('[data-testid="category-nav"]').or(page.locator('nav'))).toBeVisible({ timeout: 10000 });

    // 2. Verificar categorías
    const categories = page.locator('[data-testid="category-tab"]').or(page.locator('button[data-category]'));
    await expect(categories.first()).toBeVisible({ timeout: 5000 });

    // 3. Click en primer producto
    const firstProduct = page.locator('[data-testid="product-card"]').or(page.locator('.product-card')).first();
    await firstProduct.locator('button').click();

    // 4. Seleccionar modificador requerido (si existe)
    const requiredModifier = page.locator('input[type="radio"]').first();
    if (await requiredModifier.isVisible({ timeout: 2000 }).catch(() => false)) {
      await requiredModifier.check();
    }

    // 5. Agregar al carrito
    const addBtn = page.getByRole('button', { name: /agregar al carrito/i });
    await expect(addBtn).toBeEnabled({ timeout: 3000 });
    await addBtn.click();

    // 6. Verificar badge del carrito
    const cartBadge = page.locator('[data-testid="cart-badge"]').or(page.locator('.cart-count'));
    await expect(cartBadge).toHaveText('1', { timeout: 3000 });

    // 7. Abrir carrito y continuar
    const cartBtn = page.getByRole('button', { name: /carrito|cart/i }).first();
    await cartBtn.click();
    await page.getByRole('button', { name: /continuar/i }).click();

    // 8. Llenar datos del cliente
    await page.waitForURL(/checkout/, { timeout: 5000 });
    await page.getByLabel(/nombre/i).fill('Ana García');
    await page.getByLabel(/teléfono/i).fill('+5215512345678');
    await page.getByLabel(/correo/i).fill('ana@test.mx');
    await page.getByRole('button', { name: /continuar/i }).click();

    // 9. Seleccionar OXXO
    await page.getByText('OXXO').click();

    // 10. Realizar pedido
    await page.getByRole('button', { name: /realizar pedido/i }).click();

    // 11. Verificar pantalla de confirmación OXXO
    await expect(page.getByText(/instrucciones oxxo/i)).toBeVisible({ timeout: 10000 });

    // 12. Verificar referencia OXXO
    await expect(page.getByText(/referencia/i)).toBeVisible();

    // 13. Verificar fecha de vencimiento
    await expect(page.getByText(/válido hasta/i)).toBeVisible();

    // 14. Verificar botón WhatsApp CTA
    await expect(page.getByRole('link', { name: /whatsapp/i })).toBeVisible();

    // 15. Verificar que wasender recibió mensaje (si mocks están configurados)
    if (SUPABASE_URL && wasenderMessages.length > 0) {
      const templates = wasenderMessages.map(m => m.template);
      expect(templates).toContain('payment_pending_oxxo');
    }
  });
});
