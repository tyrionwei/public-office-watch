import { expect, test, type Page } from '@playwright/test';
import { startHomeLoadFixture } from './fixtures/home-load-recovery/server.mjs';

declare global {
  interface Window {
    __goHomePath: (path: string) => void;
    __homeRecovery: {
      calls: Array<string | null>;
      pendingAlpha: (() => void) | null;
    };
  }
}

let fixture: Awaited<ReturnType<typeof startHomeLoadFixture>>;
let scopeFixture: Awaited<ReturnType<typeof startHomeLoadFixture>>;
let fixtureOrigin = '';
let pageErrors: string[] = [];
let externalRequests: string[] = [];
test.beforeAll(async () => {
  fixture = await startHomeLoadFixture();
  scopeFixture = await startHomeLoadFixture({ electionScope: true });
});
test.afterAll(async () => { await Promise.all([fixture?.close(), scopeFixture?.close()]); });
test.beforeEach(async ({ page }) => {
  fixtureOrigin = fixture.origin;
  pageErrors = [];
  externalRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === fixtureOrigin) return route.continue();
    externalRequests.push(route.request().url());
    return route.abort();
  });
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

async function open(page: Page, path = '/') {
  // Keep the fixture election upcoming independently of the date when CI runs.
  await page.clock.setFixedTime(new Date('2026-11-27T04:00:00Z'));
  await page.goto(fixture.origin + path);
}

test('home RPC failure shows an error instead of zero or placeholders and retry restores 113 seats', async ({ page }) => {
  await open(page);
  await expect(page.locator('div[role=alert]')).toContainText('首頁資料載入失敗');
  await expect(page.getByRole('button', { name: '重試' })).toBeVisible();
  const seats = page.getByRole('heading', { name: '立法委員政黨概況' }).locator('xpath=../../..');
  await expect(seats).not.toContainText('席次合計 0');
  await expect(page.locator('main')).not.toContainText('待公告');

  await page.getByRole('button', { name: '重試' }).click();
  await expect(page.locator('div[role=alert]')).toHaveCount(0);
  await expect(page.locator('[data-races]')).toContainText('Race national');
  await expect(seats).toContainText('席次合計 113');
  await expect(seats).toContainText('甲黨');
  const calls = await page.evaluate(() => window.__homeRecovery.calls);
  expect(calls.length).toBeGreaterThanOrEqual(2);
  expect(calls.every(region => region === null)).toBe(true);
});

test('a late home response for an old region cannot replace the newly selected region', async ({ page }) => {
  await open(page, '/?region=taipei');
  await expect.poll(() => page.evaluate(() => window.__homeRecovery.calls.length)).toBe(1);
  await expect.poll(() => page.evaluate(() => Boolean(window.__homeRecovery.pendingAlpha))).toBe(true);

  await page.evaluate(() => window.__goHomePath('/?region=new-taipei-city'));
  await expect(page.locator('[data-races]')).toContainText('Race beta');
  await page.evaluate(() => window.__homeRecovery.pendingAlpha?.());
  await page.waitForTimeout(50);
  await expect(page.locator('[data-races]')).toContainText('Race beta');
  await expect(page.locator('[data-races]')).not.toContainText('Race alpha');
  expect(await page.evaluate(() => window.__homeRecovery.calls)).toEqual(['taipei', 'new-taipei-city']);
});

async function openElectionScope(page: Page, path: string) {
  fixtureOrigin = scopeFixture.origin;
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date('2027-01-03T04:00:00Z'));
  await page.goto(scopeFixture.origin + path);
}

test('county homepage promotes the exact local referendum, not invented local offices', async ({ page }) => {
  await openElectionScope(page, '/?region=taipei-city');
  await expect(page.getByRole('heading', { name: '臺北市地方公民投票第1案', exact: true, level: 2 })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看公投：臺北市地方公民投票第1案', exact: true }))
    .toHaveAttribute('href', '/elections/races/taipei-referendum-1');
  await expect(page.locator('[data-home-election-category], [data-village-candidate-directory]')).toHaveCount(0);
  await expect(page.locator('main a[href^="/elections/events/"]')).toHaveCount(0);
  await expect(page.getByRole('link', { name: /查看目前已收錄|查看村里長選區/ })).toHaveCount(0);
  await expect(page.locator('[data-local-referendum-items] a')).toHaveAttribute('href', '/elections/races/taipei-referendum-1');
  await expect(page.locator('[data-home-election-timing]')).toContainText('2027-03-20');
});

test('earlier nationwide referendum takes priority over a later presidential election', async ({ page }) => {
  await openElectionScope(page, '/?region=national');
  await expect(page.getByRole('heading', { name: '全國性公民投票第23案', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '查看公投：全國性公民投票第23案', exact: true }))
    .toHaveAttribute('href', '/elections/races/national-referendum-23');
  await expect(page.locator('[data-general-election-preview]')).toHaveCount(0);
});

test('published presidential date suppresses the unknown-date card before races exist', async ({ page }) => {
  await openElectionScope(page, '/elections?presidential=announced');
  await expect(page.locator('main a[href*="2028-01-15-national"]')).toContainText('2028-01-15');
  await expect(page.locator('[data-general-election-preview]')).toHaveCount(0);
  await openElectionScope(page, '/elections?presidential=cancelled');
  await expect(page.locator('[data-general-election-preview]')).toContainText('投票日待中選會公告');
});

test('earlier local referendum stays the county spotlight when a later mayoral race exists', async ({ page }) => {
  await openElectionScope(page, '/?region=taipei-city&mixed=yes');
  await expect(page.locator('[data-home-election-timing]')).toContainText('2027-03-20');
  await expect(page.getByRole('heading', { name: '臺北市地方公民投票第1案', exact: true, level: 2 })).toBeVisible();
  await expect(page.locator('[data-candidate-category-tabs] button')).toHaveCount(1);
  await expect(page.locator('main a[href*="2027-03-20"]')).toHaveCount(0);
  await expect(page.locator('[data-village-candidate-directory] a')).toHaveAttribute('href', /2027-12-01/);
});

test('national homepage shows the confirmed presidential date even without race details', async ({ page }) => {
  await openElectionScope(page, '/?region=national&presidential=announced');
  await expect(page.locator('[data-home-election-timing]')).toContainText('2028-01-15');
  await expect(page.getByRole('heading', { name: '2028 總統副總統選舉', exact: true })).toBeVisible();
  await expect(page.locator('[data-general-election-preview]')).toHaveCount(0);
  await openElectionScope(page, '/?region=national&presidential=cancelled');
  await expect(page.locator('[data-home-election-timing]')).toHaveCount(0);
  await expect(page.locator('[data-general-election-preview]')).toContainText('投票日待中選會公告');
});

test('mobile registered-area homepage does not show an unknown date beside an announced election', async ({ page }) => {
  fixtureOrigin = scopeFixture.origin;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date('2027-01-03T04:00:00Z'));
  await page.goto(scopeFixture.origin + '/?myElection=yes&presidential=announced');
  const card = page.locator('[data-mobile-my-election]');
  await expect(card.locator('[data-mobile-general-election]')).toContainText('2028-01-15');
  await expect(card.locator('[data-general-election-preview]')).toHaveCount(0);
});
