import { expect, test } from '@playwright/test';

const preferredArea = {
  county: { id: 'taipei-city', name: '臺北市' },
  district: { id: 'district-63000020', name: '信義區' },
  village: { id: 'village-63000020001', name: '西村里' },
  source: 'manual',
  confirmedAt: '2026-09-03T00:00:00.000Z',
};

for (const width of [1440, 390]) {
  test(`the stale referendum yields to the 2028 preview, without a fictitious polling day (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
    await page.goto('/?region=national');
    const preview = page.locator('[data-general-election-preview]');
    await expect(preview.getByRole('heading', { name: '2028 全國大選' })).toBeVisible();
    await expect(preview).toContainText('投票日待中選會公告');
    await expect(page.locator('[data-home-election-timing]')).toHaveCount(0);
    await expect(preview.getByRole('link', { name: '查看 2026 地方選舉結果' })).toHaveAttribute('href', '/elections/2026-results');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    if (width === 1440) {
      const controls = page.locator('[data-desktop-voting-region]');
      await expect(controls).toBeVisible();
      await expect(controls.getByRole('button', { name: '查看我的選票' })).toHaveCount(0);
      await expect(controls.getByRole('button', { name: '查看投開票所' })).toHaveCount(0);
      await controls.getByRole('button', { name: '設定' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    }
  });
}

test('mobile personal view keeps the saved district, 2026 archive, and a distinct national preview', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((area) => {
    localStorage.setItem('public-office-watch.voting-region-preference.v1', JSON.stringify(area));
    localStorage.setItem('public-office-watch-language', 'en');
  }, preferredArea);
  await page.clock.setFixedTime(new Date('2026-11-28T07:59:00Z'));
  await page.goto('/elections/explore');
  await expect(page.locator('[data-mobile-my-election]').getByText('NEXT VOTE', { exact: true })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-11-28T08:00:00Z'));
  await page.reload();
  await expect(page.locator('[data-voting-region-summary]')).toContainText('臺北市 信義區 西村里');
  const personal = page.locator('[data-mobile-my-election]');
  await expect(personal.getByRole('heading', { name: '2028 general election' })).toBeVisible();
  await expect(personal.getByRole('link', { name: 'Browse the 2026 local election results' })).toBeVisible();
  await expect(personal.getByText('NEXT VOTE', { exact: true })).toHaveCount(0);
  await expect(personal.locator('[data-my-polling-place]')).toHaveCount(0);
  await page.clock.setFixedTime(new Date('2026-11-28T16:00:00Z'));
  await page.reload();
  await expect(personal.getByRole('link', { name: 'View 2026 local election results' })).toBeVisible();
  await page.goto('/elections');
  await expect(page.getByRole('heading', { name: '2028 general election' })).toBeVisible();
  await expect(page.getByRole('link', { name: '2026 official results and gazettes' })).toBeVisible();
  await page.goto('/elections/2026-results');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('2026');
});
