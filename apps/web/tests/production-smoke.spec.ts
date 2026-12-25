import { expect, test } from '@playwright/test';

const expectedSupabaseOrigin = new URL(process.env.VITE_SUPABASE_URL ?? '').origin;
const knownPersonPath = '/people/e5e573d6-00f5-47b1-8e3b-55480e25fced';
const knownRacePath = '/elections/races/af72236d-da9b-42c4-bdb0-98f69c60b539';
const staleFallbackText = [
  'Loading public data...',
  'Load failed',
  'Region not found',
  'Race not found',
  '載入失敗',
  '找不到此選舉',
];

async function expectNoHorizontalOverflow(page: import('@playwright/test').Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test('production routes load real public data without application failures', async ({
  page,
  request,
}) => {
  const apiRequests: string[] = [];
  const educationRequests: string[] = [];
  const apiFailures: string[] = [];
  const browserFailures: string[] = [];
  const requestStartedAt = new Map<string, number>();
  const homePageLatencies: number[] = [];

  page.on('pageerror', (error) => {
    browserFailures.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      browserFailures.push(`console: ${message.text()}`);
    }
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin === expectedSupabaseOrigin) {
      if (url.pathname.endsWith('/rpc/election_education_distribution')) educationRequests.push(url.pathname);
      requestStartedAt.set(request.url(), Date.now());
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin !== expectedSupabaseOrigin) return;
    apiRequests.push(url.pathname);
    if (url.pathname.endsWith('/rpc/home_page_for')) {
      const startedAt = requestStartedAt.get(response.url());
      if (startedAt !== undefined) homePageLatencies.push(Date.now() - startedAt);
    }
    if (response.status() >= 400) {
      apiFailures.push(`${response.status()} ${url.pathname}${url.search}`);
    }
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    const failure = request.failure()?.errorText ?? 'request failed';
    if (url.origin === expectedSupabaseOrigin && failure !== 'net::ERR_ABORTED') {
      apiFailures.push(`${failure} ${url.pathname}${url.search}`);
    }
  });

  const landingResponse=await page.goto('/');
  expect(landingResponse?.ok()).toBe(true);
  await expect(page.getByRole('heading',{name:'深夜檔案室'})).toBeVisible();
  await expect(page.locator('.archive-hotspot')).toHaveCount(5);
  const homeApiResponsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.origin === expectedSupabaseOrigin &&
      url.pathname.endsWith('/rpc/home_page_for')
    );
  });
  const homeResponse = await page.goto('/elections/explore');
  expect(homeResponse).not.toBeNull();
  const homeHeaders = homeResponse?.headers() ?? {};
  expect(homeHeaders['content-security-policy']).toContain("default-src 'self'");
  expect(homeHeaders['strict-transport-security']).toBe('max-age=31536000');
  expect(homeHeaders['permissions-policy']).toBe('camera=(), geolocation=(self), microphone=(), payment=(), usb=()');
  await expect(page.locator('[data-national-overview]')).toBeVisible();
  const homeApiResponse = await homeApiResponsePromise;
  expect(homeApiResponse.ok()).toBe(true);
  for (let sample = 1; sample < 3; sample += 1) {
    const reloadedApiResponsePromise = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.origin === expectedSupabaseOrigin &&
        url.pathname.endsWith('/rpc/home_page_for')
      );
    });
    await page.reload();
    const reloadedApiResponse = await reloadedApiResponsePromise;
    expect(reloadedApiResponse.ok()).toBe(true);
  }

  await page.goto('/regions/taipei-city');
  await expect(page.locator('main').first()).toContainText(/臺北市|台北市/);

  await page.goto('/elections');
  await expect(page.getByRole('heading', { name: '依年份選擇大選' })).toBeVisible();
  await expect(page.locator('main a[href^="/elections/events/"]').first()).toBeVisible();

  await page.goto('/elections/events/2022-2022-11-26-local');
  await expect(page.getByRole('heading', { name: '大選總覽' })).toBeVisible();

  await page.goto(knownRacePath);
  const raceBadges = page.locator('[data-race-badges]');
  await expect(raceBadges).toBeVisible();
  const raceBadgeLabels = await raceBadges.locator(':scope > span').allTextContents();
  expect(raceBadgeLabels.length).toBeGreaterThan(1);
  expect(new Set(raceBadgeLabels).size).toBe(raceBadgeLabels.length);

  await page.goto('/people');
  const profileLinks = page.locator('main a[href^="/people/"]');
  await expect(profileLinks.first()).toBeVisible();
  const profileHref = await profileLinks.first().getAttribute('href');
  expect(profileHref).toBeTruthy();

  await page.goto(profileHref ?? '/people');
  await expect(page.locator('main h1, main h2').first()).toBeVisible();

  await page.goto('/parties');
  await expect(page.locator('main a[href^="/parties/"]').first()).toBeVisible();

  const searchInput = page.getByPlaceholder('搜尋人物、公司、政黨、選舉、地區');
  await searchInput.fill('台北');
  const searchResults = page.getByTestId('global-search-results').or(
    page.locator('#global-search').locator('xpath=../following-sibling::div'),
  );
  await expect(searchResults).toBeVisible();
  await expect(searchResults.getByText(/臺北|台北/).first()).toBeVisible();
  const regionSearchLinks = searchResults.locator('a[href^="/regions/"]');
  await expect(regionSearchLinks.first()).toHaveAttribute('href', '/regions/taipei-city');
  expect(await regionSearchLinks.count()).toBeLessThanOrEqual(4);
  await regionSearchLinks.first().click();
  await expect(page.locator('main h1')).toHaveText(/臺北市|台北市/);
  await expect(page.getByRole('heading', { name: '找不到地區' })).toHaveCount(0);

  for (const path of [knownPersonPath, knownRacePath]) {
    const response = await request.get(path, {
      headers: { accept: 'text/html' },
    });
    const html = await response.text();

    expect(response.status()).toBe(200);
    expect(html).toContain('data-server-rendered-fallback="true"');
    for (const staleText of staleFallbackText) {
      expect(html).not.toContain(staleText);
    }
  }

  for (const path of [
    '/people/00000000-0000-0000-0000-000000000000',
    '/elections/races/00000000-0000-0000-0000-000000000000',
  ]) {
    const response = await request.get(path, {
      headers: { accept: 'text/html' },
    });
    const html = await response.text();

    expect(response.status()).toBe(404);
    expect(html).toContain('content="noindex,nofollow"');
  }

  await page.waitForTimeout(500);
  expect(apiRequests.length).toBeGreaterThan(0);
  expect(educationRequests, 'Historical event should not load the paused education distribution').toEqual([]);
  expect(apiFailures).toEqual([]);
  expect(browserFailures).toEqual([]);
  expect(homePageLatencies.length).toBeGreaterThanOrEqual(3);
  const sortedHomePageLatencies = [...homePageLatencies].sort((left, right) => left - right);
  expect(sortedHomePageLatencies[Math.floor(sortedHomePageLatencies.length / 2)]).toBeLessThan(1_000);
  expect(Math.max(...sortedHomePageLatencies)).toBeLessThan(2_500);
});


test('production mobile voting area maps a neighborhood without sending it to Supabase', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-28T02:00:00Z'));
  const pollingRequests: Array<{ url: string; payload: Record<string, unknown> }> = [];
  const apiFailures: string[] = [];
  const browserFailures: string[] = [];

  page.on('pageerror', (error) => {
    browserFailures.push(`pageerror: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      browserFailures.push(`console: ${message.text()}`);
    }
  });
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== expectedSupabaseOrigin) return;
    if (url.pathname.endsWith('/rpc/polling_places_for_village')) {
      pollingRequests.push({
        url: request.url(),
        payload: request.postDataJSON() as Record<string, unknown>,
      });
    }
  });
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.origin === expectedSupabaseOrigin && response.status() >= 400) {
      apiFailures.push(`${response.status()} ${url.pathname}${url.search}`);
    }
  });
  page.on('requestfailed', (request) => {
    const url = new URL(request.url());
    const failure = request.failure()?.errorText ?? 'request failed';
    if (url.origin === expectedSupabaseOrigin && failure !== 'net::ERR_ABORTED') {
      apiFailures.push(`${failure} ${url.pathname}${url.search}`);
    }
  });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    window.localStorage.setItem('public-office-watch-chat-nudge-seen-at-v1', String(Date.now()));
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '深夜檔案室' })).toBeVisible();
  await page.getByRole('link', { name: '進入選舉與選區', exact: true }).click();
  await expect(page).toHaveURL(/\/elections$/);
  await page.getByRole('link', { name: '我的選區／地圖', exact: true }).click();
  await expect(page).toHaveURL(/\/elections\/explore$/);

  const onboarding = page.locator('[data-voting-region-onboarding]');
  await onboarding.getByRole('button', { name: '手動設定戶籍投票地區' }).click();
  const dialog = page.getByRole('dialog', { name: '我的投票地區' });
  await dialog.locator('[data-voting-county]').selectOption({ label: '新北市' });
  await dialog.locator('[data-voting-district]').selectOption({ label: '石門區' });
  const villageTrigger = dialog.locator('[data-voting-village-trigger]');
  await villageTrigger.click();
  await dialog.locator('[data-voting-village-search]').fill('老梅');
  await dialog.getByRole('option', { name: '老梅里', exact: true }).click();
  await dialog.locator('[data-voting-ballot-category]').selectOption('general');
  await dialog.getByRole('button', { name: '儲存投票地區' }).click();

  const dashboard = page.locator('[data-mobile-my-election]');
  await expect(dashboard).toBeVisible();
  await expect(page.locator('[data-voting-region-summary]')).toContainText('新北市 石門區 老梅里');
  const pollingPlaceButton = dashboard.getByRole('button', { name: '查看完整投開票所資料' });
  await pollingPlaceButton.click();
  const pollingPlacePanel = dashboard.locator('[data-my-polling-place]');
  await expect(pollingPlacePanel).toBeVisible();

  const neighborhoodInput = pollingPlacePanel.locator('[data-polling-neighborhood]');
  await neighborhoodInput.fill('15');
  await expect(pollingPlacePanel.getByText('第 0004 投開票所', { exact: true })).toBeVisible();
  await expect(pollingPlacePanel.getByText('第 0003 投開票所', { exact: true })).toHaveCount(0);
  await expect.poll(() => pollingRequests.length).toBeGreaterThan(0);
  for (const request of pollingRequests) {
    expect(request.url).not.toContain('neighborhood');
    expect(Object.keys(request.payload).sort()).toEqual(['p_event_key', 'p_village_code']);
  }

  const savedPreference = await page.evaluate(() => (
    window.localStorage.getItem('public-office-watch.voting-region-preference.v1')
  ));
  expect(savedPreference).not.toBeNull();
  expect(JSON.parse(savedPreference!).neighborhood).toBe(15);
  expect(JSON.parse(savedPreference!).ballotCategory).toBe('general');

  await page.reload();
  await expect(dashboard).toBeVisible();
  await dashboard.getByRole('button', { name: '查看完整投開票所資料' }).click();
  await expect(dashboard.locator('[data-polling-neighborhood]')).toHaveValue('15');
  await expect(dashboard.getByText('第 0004 投開票所', { exact: true })).toBeVisible();

  const storedBeforeBrowse = await page.evaluate(() => (
    window.localStorage.getItem('public-office-watch.voting-region-preference.v1')
  ));
  await page.goto('/?region=taipei-city');
  await expect(page.locator('[data-mobile-my-election]')).toHaveCount(0);
  await expect(page.locator('[data-mobile-region-browser]')).toContainText('正在瀏覽 臺北市');
  expect(await page.evaluate(() => (
    window.localStorage.getItem('public-office-watch.voting-region-preference.v1')
  ))).toBe(storedBeforeBrowse);
  await expectNoHorizontalOverflow(page);

  expect(apiFailures).toEqual([]);
  expect(browserFailures).toEqual([]);
});

function waitForPublicRead(page: import('@playwright/test').Page, suffix: string) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === expectedSupabaseOrigin && url.pathname.endsWith(suffix);
  });
}

for (const party of ['dpp', 'kmt']) {
  test(`production party candidates render for ${party}`, async ({ page }) => {
    const reads = Promise.all([
      waitForPublicRead(page, '/rest/v1/active_party_candidates'),
      waitForPublicRead(page, '/rest/v1/rpc/party_people_statistics'),
      waitForPublicRead(page, '/rest/v1/rpc/party_legal_statistics'),
    ]);
    await page.goto(`/parties/${party}`);
    const [response, peopleStats, legalStats] = await reads;
    expect(response.ok(), 'Active candidate request must complete successfully').toBe(true);
    const candidates: Array<{ person_name: string }> = await response.json();
    expect(candidates.length).toBeGreaterThan(0);
    await expect(page.getByTestId('active-party-candidates').getByRole('heading', {
      name: candidates[0].person_name, exact: true,
    }).first()).toBeVisible();

    for (const [result, title] of [[peopleStats, '人物資料概況'], [legalStats, '刑事司法紀錄概況']] as const) {
      expect(result.ok(), title + ' should load successfully').toBe(true);
      const rows: Array<{ total_people: number }> = await result.json();
      expect(rows[0]?.total_people, title + ' should have public data').toBeGreaterThan(0);
      const section = page.getByRole('heading', { name: title, exact: true }).locator('xpath=ancestor::section[1]');
      await expect(section.getByRole('img').first()).toBeVisible();
    }
  });
}

test('production Hsinchu District 2 shows public filing links', async ({ page }) => {
  const read = waitForPublicRead(page, '/rest/v1/rpc/candidate_asset_documents_for');
  await page.goto('/elections/races/518646f6-4081-4e77-92a4-cfbd998df050');
  const response = await read;
  expect(response.ok(), 'Filing query must finish successfully').toBe(true);
  const filings: Array<{ source_url: string }> = await response.json();
  const officialUrls = new Set(filings.map((row) => row.source_url));
  expect(officialUrls.size).toBeGreaterThan(0);
  const links = page.getByRole('link', { name: /財產申報文件/u });
  await expect(links.first()).toBeVisible();
  const rendered = await links.evaluateAll((rows) => rows.map((row) => (row as HTMLAnchorElement).href));
  expect(rendered.every((url) => officialUrls.has(url))).toBe(true);
});

test('production election cards fit a 360px viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 812 });
  await page.goto('/elections');
  const cards = page.locator('main a[href^="/elections/events/"]');
  await expect(cards.first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  const maxRight = await cards.evaluateAll((links) => Math.max(...links.map((link) => link.getBoundingClientRect().right)));
  expect(maxRight).toBeLessThanOrEqual(361);
});

test('production judicial directory renders unique people and exact official record references', async ({ page }) => {
  for (const width of [1440,390]) {
    await page.setViewportSize({width,height:900});
    const directoryRead=waitForPublicRead(page,'/rest/v1/rpc/judicial_people_summary_snapshot');
    await page.goto('/justice');
    const response=await directoryRead;
    expect(response.ok()).toBe(true);
    const data:Array<{payload:{people:Array<{person_id:string;party:string|null;record_count:number;records:Array<{claim_id:string;person_id:string;source_url:string}>}>;total_people:number;total_records:number}}>=await response.json();
    expect(data).toHaveLength(1);
    const snapshot=data[0].payload,rows=snapshot.people;
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map(row=>row.person_id)).size).toBe(rows.length);
    expect(rows.length).toBe(snapshot.total_people);
    expect(rows.reduce((sum,row)=>sum+row.record_count,0)).toBe(snapshot.total_records);
    expect(rows.every(row=>row.records.length===row.record_count&&row.records.every(ref=>ref.person_id===row.person_id))).toBe(true);
    const entries=page.locator('[data-judicial-person]');
    await expect(entries).toHaveCount(Math.min(24,rows.length));
    await expect(page.locator('[data-judicial-sort]')).toHaveValue('count-desc');
    await expect(page.locator('[data-judicial-filter="party"]')).toBeEnabled();
    await expect(page.locator('[data-judicial-filter="city"]')).toBeEnabled();
    await expect(page.locator('[data-judicial-filter="outcome"]')).toBeEnabled();
    const visibleIds=await entries.evaluateAll(elements=>elements.map(el=>el.getAttribute('data-judicial-person')));
    expect(new Set(visibleIds).size).toBe(visibleIds.length);
    const visible=visibleIds.map(id=>rows.find(row=>row.person_id===id)!);
    expect(visible.every(Boolean)).toBe(true);
    const expectedCounts=rows.map(row=>row.record_count).sort((a,b)=>b-a).slice(0,24);
    expect(visible.map(row=>row.record_count)).toEqual(expectedCounts);
    await expect(entries.first().locator('[data-judicial-record-count]')).toHaveAttribute('data-judicial-record-count',String(visible[0].record_count));
    await expect(entries.first().locator('[data-judicial-outcome]').first()).toBeVisible();
    const detailRead=waitForPublicRead(page,'/rest/v1/rpc/judicial_person_records_for');
    await entries.first().getByRole('button',{name:/查看司法紀錄/}).click();
    const detailResponse=await detailRead;expect(detailResponse.ok()).toBe(true);
    const refs:Array<{claim_id:string;person_id:string;source_url:string}>=await detailResponse.json();
    expect(refs.length).toBeGreaterThan(0);
    expect(refs.every(ref=>ref.person_id===visible[0].person_id)).toBe(true);
    const expectedRefs=visible[0].records.map(({claim_id,person_id,source_url})=>({claim_id,person_id,source_url})).sort((a,b)=>a.claim_id.localeCompare(b.claim_id));
    expect([...refs].sort((a,b)=>a.claim_id.localeCompare(b.claim_id))).toEqual(expectedRefs);
    const panel=page.getByRole('region',{name:'人物司法紀錄查詢結果'});
    const records=panel.locator('[data-judicial-claim]');
    await expect(records).toHaveCount(refs.length);
    const refIds=new Set(refs.map(ref=>ref.claim_id));
    const shown=await records.evaluateAll(elements=>elements.map(el=>el.getAttribute('data-judicial-claim')));
    expect(shown.every(id=>id!==null&&refIds.has(id))).toBe(true);
    await records.first().locator('summary').click();
    const id=await records.first().getAttribute('data-judicial-claim');
    const firstRef=refs.find(ref=>ref.claim_id===id);
    expect(firstRef).toBeTruthy();
    await expect(records.first().getByRole('link',{name:/法院原始來源/})).toHaveAttribute('href',firstRef!.source_url);
    await expectNoHorizontalOverflow(page);
  }
});
