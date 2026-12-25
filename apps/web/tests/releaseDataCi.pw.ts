import { expect, test } from '@playwright/test';

test('official election results open the reviewed policy and link to its source', async ({ page }) => {
  await page.goto('/elections');
  const main = page.getByRole('main');
  const results = main.getByRole('link', { name: '2026 正式當選與公報政見', exact: true });
  await expect(main.getByRole('link', { name: '查看 2026 地方選舉結果', exact: true })).toHaveAttribute('href', '/elections/2026-results');
  await results.click();
  await expect(page.getByRole('heading', { name: '2026 正式當選與公報政見' })).toBeVisible();
  await page.getByLabel('查姓名或選區').fill('李玫');
  await expect(page.getByRole('status').filter({ hasText: '符合筆數' })).toHaveText('符合筆數：1');
  const result = page.getByRole('listitem').filter({
    has: page.getByRole('heading', { name: '李玫', exact: true }),
  });
  await expect(result).toContainText(/\b3 號/u);
  const gazetteLink = result.getByRole('link', { name: '官方公報原頁', exact: true });
  await expect(gazetteLink).toBeHidden();
  await result.getByText('官方來源', { exact: true }).click();
  await expect(gazetteLink).toBeVisible();
  await expect(gazetteLink).toHaveAttribute('href', /^https:\/\/eebulletin\.cec\.gov\.tw\/.+#page=1$/u);
  await result.getByText('展開公報政見', { exact: true }).click();
  await expect(result.getByText('教育願景三支箭', { exact: false }).first()).toBeVisible();
});

test('Yunlin official result uses corrected votes and links the CEC determination', async ({ page }) => {
  await page.goto('/elections/2026-results');
  await page.getByLabel('查姓名或選區').fill('劉建國');
  const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: '劉建國', exact: true }) });
  await expect(card).toContainText('178,338');
  await expect(card.getByRole('link', { name: '12/18 重行審定結果', exact: true })).toHaveAttribute(
    'href', 'https://web.cec.gov.tw/central/article/66717',
  );
});

test('Yunlin mobile constituency keeps the winner, corrected votes and both official notices', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-25T09:30:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('public-office-watch.voting-region-preference.v1', JSON.stringify({
      county: { id: '10009', name: '雲林縣' },
      source: 'manual',
      confirmedAt: '2026-11-20T00:00:00Z',
    }));
  });
  await page.goto('/elections/explore');
  const mayor = page.locator('[data-mobile-official-results]').locator('section').filter({
    has: page.getByRole('heading', { name: /^縣市長/u }),
  });
  await expect(mayor.getByText('劉建國', { exact: false })).toBeVisible();
  await expect(mayor).toContainText('178,338');
  await expect(mayor.getByRole('link', { name: /正式當選公告/u })).toHaveAttribute('href', 'https://web.cec.gov.tw/central/article/66572');
  await expect(mayor.getByRole('link', { name: /中選會更正結果/u })).toHaveAttribute(
    'href', 'https://web.cec.gov.tw/central/article/66717',
  );
});

test('Hualien magistrate is restored with the corrected votes and the official gazette', async ({ page }) => {
  await page.goto('/elections/2026-results');
  await page.getByLabel('查姓名或選區').fill('游淑貞');
  const card = page.getByRole('heading', { name: '游淑貞', exact: true }).locator('..');
  await expect(card).toContainText('62,786');
  await expect(card.getByRole('link', { name: '12/18 重行審定結果' })).toHaveAttribute('href', 'https://web.cec.gov.tw/central/article/66717');
  await expect(card.getByRole('link', { name: '看官方公報原頁' })).toHaveAttribute('href', /^https:\/\/eebulletin\.cec\.gov\.tw\//u);
  await card.getByText('官方來源', { exact: true }).click();
  await expect(card.getByRole('link', { name: '原當選公告頁碼 2', exact: true })).toHaveAttribute(
    'href', 'https://web.cec.gov.tw/api/file/75e342d7-567e-48b9-bf11-bf9bf690df09.pdf#page=2',
  );
});

test('Hualien mobile constituency separates the original proclamation from corrected result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2026-12-17T09:30:00Z'));
  await page.addInitScript(() => {
    localStorage.setItem('public-office-watch.voting-region-preference.v1', JSON.stringify({
      county: { id: '10015', name: '花蓮縣' },
      source: 'manual',
      confirmedAt: '2026-11-20T00:00:00Z',
    }));
  });
  await page.goto('/elections/explore');
  const mayor = page.locator('[data-mobile-official-results]').locator('section').filter({
    has: page.getByRole('heading', { name: /^縣市長/u }),
  });
  await expect(mayor.getByText('本站尚未收錄可核驗的正式當選公告。', { exact: true })).toBeVisible();
  await expect(mayor.getByText('游淑貞', { exact: false })).toHaveCount(0);
  await expect(mayor).not.toContainText('62,786');
  await expect(mayor.getByRole('link', { name: /正式當選公告|中選會更正結果/u })).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-12-18T09:30:00Z'));
  await page.reload();
  await expect(mayor.getByText('游淑貞', { exact: false })).toBeVisible();
  await expect(mayor).toContainText('62,786');
  await expect(mayor.getByRole('link', { name: '正式當選公告 · 2026-12-04', exact: true })).toHaveAttribute(
    'href', 'https://web.cec.gov.tw/api/file/75e342d7-567e-48b9-bf11-bf9bf690df09.pdf#page=2',
  );
  await expect(mayor.getByRole('link', { name: '中選會更正結果 · 2026-12-18', exact: true })).toHaveAttribute(
    'href', 'https://web.cec.gov.tw/central/article/66717',
  );
});

test('mobile asset disclosures filter by office and district and restore a sorted share link', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 812 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (value: string) => sessionStorage.setItem('ci-filtered-link', value) },
    });
  });
  await page.goto('/asset-disclosures');
  const directory = page.locator('[data-property-directory]');
  const rows = directory.locator('[data-property-mobile-list] [data-property-comparison-row]');
  const names = rows.locator('[data-property-candidate-name]');
  const sort = directory.getByLabel('排序', { exact: true });
  await expect(directory.getByRole('heading', { name: '財產申報', exact: true })).toBeVisible();
  await directory.getByRole('button', { name: '篩選', exact: true }).click();
  await directory.getByLabel('縣市', { exact: true }).selectOption('新竹市');
  await directory.getByLabel('參選職位', { exact: true }).selectOption('council');
  await directory.getByLabel('選區', { exact: true }).selectOption('2');
  await expect(directory.getByLabel('選舉年份')).toHaveValue('2026');
  await expect(sort).toHaveValue('assets-desc');
  await expect(rows.nth(2)).toBeVisible();
  await expect(rows.first().locator('summary')).toContainText('第2區');
  await expect(rows.first().locator('summary')).toContainText('新竹市');
  const firstDescending = await names.first().textContent();
  await sort.selectOption('assets-asc');
  await expect(names.first()).not.toHaveText(firstDescending ?? '');
  const firstAscending = await names.first().textContent();
  await rows.first().locator('summary').click();
  await expect(rows.first().locator('[data-asset-breakdown]')).toBeVisible();
  await expect(rows.first().locator('a[href^="https://pdps-dec.cec.gov.tw/"]').first()).toBeVisible();
  await directory.getByRole('button', { name: '複製篩選連結' }).click();
  await expect(directory.getByText('已複製篩選連結。')).toBeVisible();
  const link = await page.evaluate(() => sessionStorage.getItem('ci-filtered-link'));
  expect(link).toBeTruthy();
  await page.goto(link!);
  await expect(sort).toHaveValue('assets-asc');
  await expect(names.first()).toHaveText(firstAscending ?? '');
  await expect(rows.first().locator('summary')).toContainText('第2區');
});

test('election cards stay inside a 360px viewport after loading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 812 });
  await page.goto('/elections');
  const cards = page.locator('main a[href^="/elections/events/"]');
  await expect(cards.first()).toBeVisible();
  // Stress the real card's long, unbroken region-label layout, not the data API.
  const region = cards.first().getByText('區域', { exact: true }).locator('xpath=following-sibling::p');
  await region.evaluate((label) => { label.textContent = 'LongRegionWithoutSpaces'.repeat(24); });
  expect(await region.evaluate((label) => label.scrollWidth)).toBeGreaterThan(
    await region.evaluate((label) => label.clientWidth),
  );
  const layout = await cards.evaluateAll((links) => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    lastEdge: Math.max(...links.map((link) => link.getBoundingClientRect().right)),
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport + 1);
  expect(layout.lastEdge).toBeLessThanOrEqual(layout.viewport + 1);
});
