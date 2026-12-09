import { expect, test } from '@playwright/test';

test('mobile people search shows a compact and keyboard-accessible identity row @mobile-ci', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/people?q=' + encodeURIComponent('範例人物甲'));

  const row = page.locator('main a[href="/people/person-example-a"]');
  await expect(row).toBeVisible();
  await expect(row).toContainText('範例人物甲');
  await expect(row).toContainText('北部都會區');
  const party = row.locator('.theme-party-chip');
  await expect(party).toHaveText('民主進步黨');
  await expect(party).toHaveCSS('border-top-color', 'rgb(143, 227, 178)');

  // This fixture has a mock photo but no curated sprite; do not use an unrelated image.
  const glyph = row.locator('svg[focusable="false"]');
  await expect(glyph).toBeVisible();
  await expect(row.locator('img')).toHaveCount(0);
  const glyphBox = await glyph.boundingBox();
  const nameBox = await row.getByText('範例人物甲', { exact: true }).boundingBox();
  const rowBox = await row.boundingBox();
  expect(glyphBox!.x + glyphBox!.width).toBeLessThan(nameBox!.x);
  expect(rowBox!.height).toBeGreaterThanOrEqual(44);
  expect(rowBox!.height).toBeLessThan(100);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);

  await row.focus();
  await expect(row).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/people\/person-example-a$/);
});


test('mobile People immediately shows results and keeps advanced filters available @mobile-ci', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/people');

  const row = page.locator('main a[href^="/people/"]').first();
  await expect(row).toBeVisible();
  await expect(row).toBeInViewport({ ratio: 0.25 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  const filters = page.locator('aside button[aria-controls]');
  const advanced = page.locator('aside [id]').filter({ has: page.getByRole('combobox', { includeHidden: true }) });
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('aside').getByRole('combobox')).toHaveCount(0);
  await filters.click();
  await expect(filters).toHaveAttribute('aria-expanded', 'true');
  await expect(advanced.getByRole('combobox')).toHaveCount(4);
  await filters.click();
  await expect(page.locator('aside').getByRole('combobox')).toHaveCount(0);

  await page.goto('/people?party=' + encodeURIComponent('民主進步黨'));
  await expect(filters).toContainText('(1)');
  await expect(page.locator('main a[href^="/people/"]').first().locator('.theme-party-chip')).toHaveText('民主進步黨');
  await expect(page.locator('aside a[href="/people"]')).toBeVisible();
});
