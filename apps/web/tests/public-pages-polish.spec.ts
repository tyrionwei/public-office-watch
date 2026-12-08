import { expect, test } from '@playwright/test';

test('mobile home does not request the desktop map, desktop still does', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto('/');
  await expect(page.locator('[data-mobile-region-browser]')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.filter(url => /TaiwanCountyMap|taiwanCountyMap/.test(url))).toEqual([]);
  await page.setViewportSize({ width: 1440, height: 860 });
  await expect.poll(() => requests.some(url => /TaiwanCountyMap|taiwanCountyMap/.test(url))).toBe(true);
});

test('result browsing loads gazette text only on expansion and retains the original source', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  const requests: string[] = [];
  page.on('request', request => { if (request.url().includes('/gazettes/20261206/')) requests.push(request.url()); });
  await page.goto('/elections/2026-results');
  await expect(page.getByRole('heading', { name: '2026 正式當選與公報政見' })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('940');
  expect(requests).toEqual([]);
  const control = page.getByText('展開公報政見', { exact: true }).first();
  const disclosure = control.locator('..');
  const request = page.waitForResponse(response => /\/gazettes\/20261206\/\d{5}\.json$/.test(response.url()));
  await control.click();
  expect((await request).ok()).toBe(true);
  await expect(disclosure).not.toContainText('正在載入公報文字');
  await expect(disclosure).not.toContainText('公報文字載入失敗');
  expect(requests).toHaveLength(1);
  await expect(control.locator('../..').getByRole('link', { name: '官方公報原頁' })).toBeVisible();
});

test('mobile search offers a feature shortcut instead of treating it as a person', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto('/');
  await page.getByRole('button', { name: '搜尋', exact: true }).click();
  await page.getByRole('searchbox').fill('選舉結果');
  const shortcut = page.getByRole('region', { name: '功能捷徑' }).getByRole('link', { name: '2026 選舉結果與公報' });
  await expect(shortcut).toHaveAttribute('href', '/elections/2026-results');
  await shortcut.click();
  await expect(page.getByRole('heading', { name: '2026 正式當選與公報政見' })).toBeVisible();
});
