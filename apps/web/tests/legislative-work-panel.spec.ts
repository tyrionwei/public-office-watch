import { expect, test } from '@playwright/test';
import { startPersonClaimFixture } from './fixtures/person-claim-isolation/server.mjs';

// Each fixture cold-starts an isolated Vite process; keep assertions unchanged.
test.describe.configure({ timeout: 120_000 });
let fixture: Awaited<ReturnType<typeof startPersonClaimFixture>>;
const personId = 'person-example-a';
const source = 'https://ppg.ly.gov.tw/ppg/sittings/2026111842/details';
const vote = (title: string) => ({ title, source, choice: 'yes', meeting: 8 });
const empty = { attendance: [], votes: [], consentVotes: [], oral: [], written: [] };
const profile = { attendanceThroughSitting: 8,
  term: 11, personId, name: '測試人物',
  tenure: { start: '2024-02-01', end: null, source },
  sessions: {
    '3': { ...empty, eligible: { attendance: null, votes: 193, consentVotes: 0 }, consentCoverage: { status: 'incomplete', unit: 'nominee' } },
    '5': { ...empty, eligible: { attendance: 0, votes: null, consentVotes: 0 }, oral: [{ title: '較早會期的質詢', source, date: '2026-04-10' }] },
    '6': {
      ...empty, eligible: { attendance: 8, votes: 34, consentVotes: 27 }, attendance: [{ title: '會次出席名冊', source, dates: ['2026-11-20', '2026-12-01'], status: 'present' }, { title: '另次會議名冊', source, date: '2026-10-27', status: 'leave' }],
      votes: Array.from({ length: 13 }, (_, i) => i === 0 ? { ...vote('覆議案｜是否維持院會原決議'), decisionAxis: 'maintain_resolution' } : vote('一般表決 ' + (i + 1))),
      consentVotes: [{ title: '個別同意權投票', source, choice: 'reject', meeting: 1 }],
      written: [{ title: '已登記的書面質詢', source, status: 'registered_only' }],
    },
  },
};

test.beforeAll(async () => { fixture = await startPersonClaimFixture(); });
test.afterAll(async () => { await fixture?.close(); });

test('work records use one shard and keep source-linked categories collapsed on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const requested: string[] = [];
  await page.route('**/legislative-profiles/v1/*', async (route) => {
    const path = new URL(route.request().url()).pathname;
    requested.push(path);
    if (path.endsWith('/index.json')) return route.fulfill({ json: [personId] });
    if (path.endsWith('/' + personId + '.json')) return route.fulfill({ json: profile });
    return route.abort();
  });
  await page.goto(fixture.origin + '/people/' + personId);
  const heading = page.getByRole('heading', { name: '立院工作紀錄' });
  await expect(page.locator('[data-person-profile-hero]')).toBeVisible();
  // Start on the real person route. A mobile user may need to scroll past existing sections.
  await page.getByRole('heading', { name: '參選紀錄', exact: true }).scrollIntoViewIfNeeded();
  await expect(heading).toBeVisible();
  const panel = page.locator('[data-legislative-profile]');
  await expect(panel.getByRole('combobox', { name: '會期' })).toHaveValue('6');
  await expect(panel.locator('details[open]')).toHaveCount(0);
  await expect(panel.locator('[data-legislative-metric=attendance]')).toHaveText('1 / 8');
  await expect(panel.locator('[data-legislative-metric=votes]')).toHaveText('已收錄 13 筆');
  await expect(panel.locator('[data-legislative-metric=consentVotes]')).toHaveText('1 / 27');
  await expect(panel.getByText('會次出席名冊')).toHaveCount(0);
  await expect(panel.locator('[data-legislative-session-scope]')).toContainText('第 1–8 次院會');
  await panel.getByText('統計怎麼算？', { exact: true }).click();
  await expect(panel.getByText('未列名不等於缺席', { exact: false })).toBeVisible();
  await panel.getByText('統計怎麼算？', { exact: true }).click();
  expect(requested).toEqual(['/legislative-profiles/v1/index.json', '/legislative-profiles/v1/' + personId + '.json']);

  const attendance = panel.locator('[data-legislative-category=attendance]');
  await attendance.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(attendance.getByText('會次共用名冊，非逐日簽到')).toBeVisible();
  await expect(attendance.getByText('未收錄請假原因')).toBeVisible();
  await expect(attendance.getByRole('link', { name: '官方來源' }).first()).toHaveAttribute('href', source);
  const votes = panel.locator('[data-legislative-category=votes]');
  await votes.locator('summary').click();
  await expect(votes.locator('li')).toHaveCount(12);
  await expect(votes.getByText('維持原決議（反對覆議）', { exact: true })).toBeVisible();
  await expect(votes.getByText('僅核到會次').first()).toBeVisible();
  await expect(votes.getByText('個別同意權投票')).toHaveCount(0);
  await votes.getByRole('button', { name: /顯示更多/ }).click();
  await expect(votes.locator('li')).toHaveCount(13);
  const written = panel.locator('[data-legislative-category=written]');
  await written.locator('summary').click();
  await expect(written.getByText('已登記；原文或答覆未確認')).toBeVisible();
  await expect(written.getByRole('link', { name: '正式答覆' })).toHaveCount(0);
  await panel.getByRole('combobox', { name: '會期' }).selectOption('5');
  await expect(panel.locator('[data-legislative-metric=votes]')).toHaveText('未完整盤點');
  await expect(panel.locator('[data-legislative-metric=written]')).toHaveText('未完整盤點');
  await expect(panel.locator('details[open]')).toHaveCount(0);
  await panel.locator('[data-legislative-category=oral] summary').click();
  await expect(panel.getByText('較早會期的質詢')).toBeVisible();
  await panel.getByRole('combobox', { name: '會期' }).selectOption('3');
  await expect(panel.locator('[data-legislative-metric=votes]')).toHaveText('未完整盤點');
  await panel.getByRole('combobox', { name: '會期' }).selectOption('all');
  await expect(panel.locator('[data-legislative-metric=votes]')).toHaveText('已收錄 13 筆');
  await expect(panel.locator('[data-legislative-metric=written]')).toHaveText('已收錄 1 筆');
  await expect(panel.getByText('同意權資料未齊，暫不顯示比率。')).toBeVisible();
  await expect(panel.locator('[data-legislative-metric=consentVotes]')).toHaveText('1（分母未核清）');
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('a failed index is distinguishable from no coverage and can be retried', async ({ page }) => {
  let attempts = 0;
  let temporarilyUnavailable = true;
  await page.route('**/legislative-profiles/v1/*', async (route) => {
    if (route.request().url().endsWith('/index.json')) {
      attempts++;
      return temporarilyUnavailable ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ json: [personId] });
    }
    return route.fulfill({ json: profile });
  });
  await page.goto(fixture.origin + '/people/' + personId);
  await page.getByRole('heading', { name: '參選紀錄', exact: true }).scrollIntoViewIfNeeded();
  const retry = page.getByRole('button', { name: /重試.*立院|重試載入|^重試$/ });
  await expect(retry).toBeVisible();
  const attemptsBeforeRetry = attempts;
  expect(attemptsBeforeRetry).toBeGreaterThan(0);
  temporarilyUnavailable = false;
  await retry.click();
  await expect(page.locator('[data-legislative-profile]')).toBeVisible();
  expect(attempts).toBe(attemptsBeforeRetry + 1);
});
