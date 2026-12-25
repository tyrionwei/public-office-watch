import { expect, test } from '@playwright/test';
import { startPersonClaimFixture } from './fixtures/person-claim-isolation/server.mjs';

// Each fixture cold-starts an isolated Vite process; keep assertions unchanged.
test.describe.configure({ timeout: 120_000 });
let fixture: Awaited<ReturnType<typeof startPersonClaimFixture>>;
test.beforeAll(async () => { fixture = await startPersonClaimFixture(); });
test.afterAll(async () => { await fixture?.close(); });

test('phone profile recovers broken portraits and exposes real sections before supplementary details', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let manifestReads = 0;
  await page.route('**/legislative-profiles/v1/index.json', route => {
    manifestReads++;
    return route.fulfill({ json: [] });
  });
  await page.route('https://example.com/**', route => route.abort());
  await page.goto(fixture.origin + '/people/person-example-a');
  const hero = page.locator('[data-person-profile-hero]');
  await expect(hero.getByRole('heading', { name: '範例人物甲' })).toBeVisible();
  await expect(hero.locator('[data-person-portrait-fallback]')).toBeVisible();
  await expect(hero.locator('img')).toHaveCount(0);
  const photo = await hero.locator('figure').boundingBox();
  const meta = await hero.locator('[data-person-meta]').boundingBox();
  expect(Math.abs(meta!.x - photo!.x)).toBeLessThan(2);
  expect(meta!.width).toBeGreaterThan(photo!.width * 3);
  const nav = page.getByRole('navigation', { name: '人物資料捷徑' });
  const races = nav.getByRole('link', { name: '參選與政見' });
  await expect(races).toBeInViewport();
  await expect(nav.getByRole('link', { name: '立院工作' })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: '財產申報' })).toHaveCount(0);
  const basics = page.locator('[data-person-basics]');
  await expect(basics).not.toHaveAttribute('open', '');
  await basics.locator('summary').click();
  await expect(basics.getByText('性別', { exact: true })).toBeVisible();
  await races.click();
  await expect(page).toHaveURL(/#candidacies$/);
  await expect(page.getByRole('heading', { name: '參選紀錄', exact: true })).toBeInViewport();
  await expect(page.locator('[data-person-mobile-sources] details')).not.toHaveAttribute('open', '');
  expect(manifestReads).toBe(1);
});

test('desktop keeps basic details and full quality note available; valid work shortcut targets this profile', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 844 });
  await page.route('**/legislative-profiles/v1/index.json', route => route.fulfill({ json: ['person-example-a'] }));
  await page.route('**/legislative-profiles/v1/person-example-a.json', route => route.fulfill({ status: 503, body: '' }));
  await page.goto(fixture.origin + '/people/person-example-a');
  const work = page.getByRole('navigation', { name: '人物資料捷徑' }).getByRole('link', { name: '立院工作' });
  await expect(work).toHaveAttribute('href', '#legislative-work');
  await expect(page.locator('[data-person-basics]')).toHaveAttribute('open', '');
  await expect(page.getByRole('link', { name: /了解資料品質限制/ })).toHaveAttribute('href', '/data-guidance');
  await work.click();
  await expect(page).toHaveURL(/#legislative-work$/);
  await expect(page.locator('#legislative-work')).toBeInViewport();
  await expect(page.locator('#legislative-work').getByRole('button', { name: '重試' })).toBeVisible();
});