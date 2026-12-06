import { expect, test, type Page } from '@playwright/test';

const racePath = '/elections/races/ea1efd78-28f2-406e-b96f-c3640f465eed';
const personPath = '/people/49a7d775-31da-413c-aa2a-f9e6190fcade';

async function expectNoHorizontalOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth,
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
}

test.use({ viewport: { width: 360, height: 640 } });

test('mobile race shows three candidates side by side without a wide table', async ({ page }) => {
  await page.goto(racePath);

  const choices = page.getByRole('checkbox', { name: /^比較 /u });
  await expect(choices.first()).toBeVisible();
  expect(await choices.count()).toBeGreaterThanOrEqual(3);
  await choices.nth(0).click();
  await choices.nth(1).click();

  await expect(choices.nth(2)).toBeEnabled();
  await choices.nth(2).click();
  await expect(page.getByText('已選 3/3 人')).toBeVisible();
  if (await choices.count() > 3) await expect(choices.nth(3)).toBeDisabled();
  const comparison = page.locator('[data-candidate-comparison]');
  await expect(comparison).toBeVisible();
  const headers = comparison.locator('[data-comparison-candidate]');
  await expect(headers).toHaveCount(3);
  const positions = await headers.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, top, right } = element.getBoundingClientRect();
      return { left, top, right };
    }),
  );
  expect(new Set(positions.map(({ top }) => top)).size).toBe(1);
  expect(positions[0].left).toBeGreaterThanOrEqual(0);
  expect(positions[2].right).toBeLessThanOrEqual(360);
  expect(positions[0].right).toBeLessThan(positions[1].left);
  expect(positions[1].right).toBeLessThan(positions[2].left);
  expect(await comparison.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
  const touchTarget = await choices.first().locator('xpath=..').boundingBox();
  expect(touchTarget?.width).toBeGreaterThanOrEqual(44);
  expect(touchTarget?.height).toBeGreaterThanOrEqual(44);
  await expectNoHorizontalOverflow(page);
});

test('desktop race keeps four-person comparison', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(racePath);

  const choices = page.getByRole('checkbox', { name: /^比較 /u });
  await expect(choices.first()).toBeVisible();
  expect(await choices.count()).toBeGreaterThanOrEqual(4);
  await choices.nth(0).click();
  await choices.nth(1).click();
  await expect(choices.nth(2)).toBeEnabled();
  await choices.nth(2).click();
  await expect(page.getByText('已選 3/4 人')).toBeVisible();
});

test('mobile person and party profiles keep their identity cards in the viewport', async ({ page }) => {
  await page.goto(personPath);
  await expect(page.locator('[data-person-profile-hero]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const personSectionTops = await page.evaluate(() => ({
    legal: document.querySelector('[data-person-mobile-legal]')?.getBoundingClientRect().top ?? 0,
    finance: document.querySelector('[data-person-mobile-finance]')?.getBoundingClientRect().top ?? 0,
    resume: document.querySelector('[data-person-mobile-resume]')?.getBoundingClientRect().top ?? 0,
    sources: document.querySelector('[data-person-mobile-sources]')?.getBoundingClientRect().top ?? 0,
    feedback: document.querySelector('#person-feedback')?.getBoundingClientRect().top ?? 0,
  }));
  expect(personSectionTops.legal).toBeLessThan(personSectionTops.finance);
  expect(personSectionTops.finance).toBeLessThan(personSectionTops.resume);
  expect(personSectionTops.resume).toBeLessThan(personSectionTops.sources);
  expect(personSectionTops.resume).toBeLessThan(personSectionTops.feedback);
  expect(personSectionTops.feedback).toBeLessThan(personSectionTops.sources);
  await expect(page.locator('[data-person-data-summary]')).toHaveCount(0);

  await page.goto('/parties/dpp');
  await expect(page.locator('[data-party-profile-hero]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
