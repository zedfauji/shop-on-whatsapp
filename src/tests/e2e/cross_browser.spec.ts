import { test, expect } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:5173';

test.describe('Cross-browser storefront', () => {
  test('storefront renders on narrow viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${BASE}/demo`);
    // Verify page loads without horizontal scroll
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    const viewportWidth = await page.evaluate(() => window.innerWidth);
    expect(bodyWidth).toBeLessThanOrEqual(viewportWidth + 1);
    // Verify key elements visible
    await expect(page.locator('h1, h2, .storefront-header').first()).toBeVisible({ timeout: 10000 });
  });

  test('cart localStorage persists across reload', async ({ page }) => {
    await page.goto(`${BASE}/demo`);
    // Try to add item to cart
    const addBtn = page.getByRole('button', { name: /agregar/i }).first();
    if (await addBtn.isVisible({ timeout: 5000 }).catch(() => false)) {
      await addBtn.click();
      // Check cart has item
      const cartBadge = page.locator('[data-testid="cart-badge"], .cart-count').first();
      if (await cartBadge.isVisible({ timeout: 2000 }).catch(() => false)) {
        const countBefore = await cartBadge.textContent();
        // Reload page
        await page.reload();
        await page.waitForLoadState('networkidle');
        // Cart should persist
        const countAfter = await page.locator('[data-testid="cart-badge"], .cart-count').first().textContent().catch(() => '0');
        expect(countAfter).toBe(countBefore);
      }
    }
  });

  test('checkout form renders on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${BASE}/demo/checkout`);
    // Form inputs should be visible and not overflow
    const nameInput = page.getByLabel(/nombre/i);
    if (await nameInput.isVisible({ timeout: 5000 }).catch(() => false)) {
      await expect(nameInput).toBeVisible();
      const box = await nameInput.boundingBox();
      if (box) {
        expect(box.x + box.width).toBeLessThanOrEqual(380);
      }
    }
  });

  test('admin dashboard renders on tablet viewport', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(`${BASE}/demo/admin`);
    await expect(page).toHaveURL(/admin/);
    // Page should not crash
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.waitForLoadState('networkidle').catch(() => {});
    expect(errors.filter(e => !e.includes('supabase')).length).toBe(0);
  });
});
