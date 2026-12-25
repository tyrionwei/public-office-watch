import { expect, test } from '@playwright/test';

test('mobile home does not request the desktop map, desktop still does', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.setViewportSize({ width: 390, height: 860 });
  await page.goto('/elections/explore');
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
  await expect(page.getByRole('status')).toContainText('941');
  expect(requests).toEqual([]);
  const control = page.getByText('展開公報政見', { exact: true }).first();
  const disclosure = control.locator('..');
  const request = page.waitForResponse(response => /\/gazettes\/20261206\/\d{5}\.json$/.test(response.url()));
  await control.click();
  expect((await request).ok()).toBe(true);
  await expect(disclosure).not.toContainText('正在載入公報文字');
  await expect(disclosure).not.toContainText('公報文字載入失敗');
  expect(requests).toHaveLength(1);
  const card = control.locator('../..');
  await expect(card.getByRole('link', { name: '官方公報原頁', exact: true })).toBeHidden();
  await card.getByText('官方來源', { exact: true }).click();
  await expect(card.getByRole('link', { name: '官方公報原頁', exact: true })).toBeVisible();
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

test('Yunlin corrected votes and their source do not leak to other races', async ({ page }) => {
  await page.goto('/elections/2026-results');
  const query = page.getByLabel('查姓名或選區');
  await query.fill('劉建國');
  const card = page.getByRole('heading', { name: '劉建國', exact: true }).locator('..');
  await expect(card).toContainText('3 號');
  await expect(card).toContainText('178,338 票');
  await expect(card.getByRole('link', { name: '12/18 重行審定結果' })).toHaveAttribute('href', 'https://web.cec.gov.tw/central/article/66717');
  await query.fill('曹以標');
  await expect(page.getByRole('heading', { name: '曹以標', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '12/18 重行審定結果' })).toHaveCount(0);
});

test('mobile explore gives people and elections distinct labeled icons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const explore = page.locator('[data-mobile-bottom-nav] button[aria-expanded]');
  await expect(explore).toHaveAttribute('aria-expanded', 'false');
  await explore.click();
  await expect(explore).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: '探索', exact: true })).toHaveCount(0);
  const menu = page.getByRole('dialog');
  const people = menu.locator('a[href="/people"]');
  const elections = menu.locator('a[href="/elections"]');
  await expect(people).toBeVisible();
  await expect(elections).toBeVisible();
  const paths = await Promise.all([explore, people, elections].map(node => node.locator('svg path').getAttribute('d')));
  expect(paths.every(Boolean)).toBe(true);
  expect(new Set(paths).size).toBe(3);
});

test('mobile asset disclosure places warnings next to estimated amounts', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/asset-disclosures');
  const amount = page.locator('[data-property-comparison-row] summary [aria-label^="推估資產："]').filter({ hasText: /金額待核|有金額排除/ }).first();
  await expect(amount).toBeVisible();
  await expect(amount.locator('..')).toHaveText(/元/);
  await expect(amount.locator('..').locator('span').filter({ hasText: /金額待核|有金額排除/ }).last()).toBeVisible();
});
