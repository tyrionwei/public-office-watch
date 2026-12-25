import {test,expect} from '@playwright/test';
for(const width of [1440,390,320]){
 test(`archive home and verified data comparison at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');await expect(page.getByRole('heading',{name:'深夜檔案室'})).toBeVisible();
  await expect(page.locator('.archive-icon')).toHaveCount(2);
  if(width>=768)await page.locator('.archive-hotspot[href="/pledges"]').click();
  else{await page.getByRole('button',{name:'切換到 政見追蹤'}).click();await page.getByRole('link',{name:'進入政見追蹤'}).click();}
  await expect(page).toHaveURL(/\/pledges$/);
  await expect(page.getByText('940 筆參選政見')).toBeVisible();
  const pledges=page.locator('.archive-list-row input');await pledges.nth(0).check();await pledges.nth(1).check();
  await page.getByRole('button',{name:'比較 (2/3)'}).click();await expect(page.locator('.archive-compare-card')).toHaveCount(2);
  await expect(page.locator('.archive-compare-card').first().getByText('官方公報原頁',{exact:false})).toBeVisible();
  await page.goto('/asset-disclosures');await expect(page.getByText('符合條件 1574 筆')).toBeVisible();
  const assets=page.locator('.archive-property-check');await assets.nth(0).check();await assets.nth(1).check();
  await page.getByRole('button',{name:'比較 (2/3)'}).click();await expect(page.locator('.archive-compare-card')).toHaveCount(2);
  await expect(page.getByText('— 代表資料未列，不等於零。')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto('/legislative-work');await expect(page.getByText('123 位立委（本屆現任及曾任）')).toBeVisible();
  await page.goto('/elections');
  await expect(page.getByText('2026 · 243 個選區')).toBeVisible();
  const election = page.locator('.archive-dir-elections');
  await election.getByRole('searchbox').fill('台北市');
  await expect(election.locator('details').first()).toContainText('臺北市');
  await election.locator('details').first().locator('summary').click();
  await expect(election.getByRole('link',{name:'中選會開票來源'}).first()).toBeVisible();
  await expect(election.getByRole('link',{name:'選區完整資料'}).first()).toBeVisible();
  await page.goto('/justice');await expect(page.getByRole('heading',{name:'司法紀錄'})).toBeVisible();
  expect(errors).toEqual([]);
 });
}

test('desktop archive hotspot labels stay visible and clickable at every supported aspect ratio',async({page})=>{
 for(const [width,height] of [[1920,800],[1920,1080],[2560,1080],[1536,700],[1440,900],[1366,768],[1024,768],[820,660],[844,390],[3440,1440],[900,1080]]){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.locator('.archive-hotspot')).toHaveCount(5);
  await expect(page.locator('.archive-quick')).toHaveCount(0);
  await expect.poll(async()=>page.evaluate(()=>[...document.querySelectorAll('.archive-hotspot>span')].filter(label=>{
   const r=label.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit?.closest('.archive-hotspot')!==label.parentElement;
  }).map(label=>label.textContent)),{message:`hotspot hit targets ${width}x${height}`}).toEqual([]);
  await expect.poll(async()=>page.evaluate(()=>{
   const bounds=document.querySelector('.archive-scene-wrap')!.getBoundingClientRect();
   return [...document.querySelectorAll('.archive-hotspot>span')].filter(label=>{
    const r=label.getBoundingClientRect();return r.left<bounds.left+8||r.right>bounds.right-8||r.top<bounds.top+8||r.bottom>bounds.bottom-8;
   }).map(label=>label.textContent);
  }),{message:`hotspot visibility ${width}x${height}`}).toEqual([]);
  await page.locator('.archive-hotspot[href="/asset-disclosures"]>span').click();
  await expect(page).toHaveURL(/\/asset-disclosures$/);
 }
});
for(const width of [1440,390]){
 test(`archive secondary detail pages preserve search, data and source links at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('[data-site-identity]')).toContainText('非政府機關');
  const search=page.locator('.archive-header-search input');
  await search.fill('台北');
  const regions=page.getByTestId('global-search-results').locator('a[href^="/regions/"]');
  await expect(regions.first()).toHaveAttribute('href','/regions/taipei-city');
  expect(await regions.count()).toBeLessThanOrEqual(4);
  await regions.first().click();
  await expect(page).toHaveURL(/\/regions\/taipei-city$/);
  await expect(page.locator('.archive-region-hero h1')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.locator('.archive-region-hero a[href="/elections/explore"]').click();
  await expect(page).toHaveURL(/\/elections\/explore$/);
  await page.goto('/');
  await page.locator('.archive-header-search input').fill('範例公司甲');
  const company=page.getByTestId('global-search-results').getByText('範例公司甲',{exact:true});
  await expect(company).toBeVisible();
  await expect(company.locator('xpath=ancestor::a')).toHaveCount(0);
  await expect(page.getByTestId('global-search-results').getByText('詳情頁未啟用')).toBeVisible();
  await page.goto('/people?q='+encodeURIComponent('範例人物甲'));
  await expect(page.locator('main a[href="/people/person-example-a"]')).toBeVisible();
  await page.locator('main a[href="/people/person-example-a"]').click();
  await expect(page.locator('[data-person-profile-hero] h1')).toHaveText('範例人物甲');
  await expect(page.locator('[data-person-basics]')).toBeVisible();
  await page.goto('/elections/races/1ddcde35-f1ed-4e38-8652-ceb5e616f91a');
  await expect(page.locator('[data-archive-race-snapshot] h1')).toBeVisible();
  await expect(page.getByRole('link',{name:'中選會開票來源'})).toBeVisible();
  await page.goto('/elections/races/race-example-council');
  await expect(page.locator('.archive-race-hero h1')).toBeVisible();
  const checks=page.locator('.archive-race-roster input[type=checkbox]');
  await expect(checks.first()).toBeVisible();
  await expect(page.getByLabel('候選人排序').locator('option[value=votes]')).toHaveAttribute('disabled','');
  await checks.nth(0).click();await expect(checks.nth(0)).toBeChecked();await checks.nth(1).click();await expect(checks.nth(1)).toBeChecked();
  await page.getByRole('button',{name:width<768?'看 2 人比較':'比較 2 人'}).click();
  await expect(page.locator('#candidate-comparison')).toBeInViewport();
  await expect(page.locator('[data-comparison-candidate]')).toHaveCount(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto('/parties/dpp');
  await expect(page.locator('[data-party-profile-hero] h1')).toHaveText('民主進步黨');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.goto('/about?imageCredit=a0959bb6-fc41-4012-b5dc-52d136c4bb73');
  await expect(page.locator('[data-sprite-credit]')).toHaveCount(1);
  await expect(page.locator('[data-credit-source]')).toHaveCount(1);
  await expect(page.locator('[data-credit-license]')).toHaveCount(1);
  await page.goto('/updates');
  await expect(page.locator('main')).toBeVisible();
  expect(errors).toEqual([]);
 });
}

test('one unavailable official county shard does not hide successful results from other counties',async({page})=>{
 await page.route('**/assets/63000-*.js',route=>route.abort());
 await page.goto('/elections');
 const directory=page.locator('.archive-dir-elections');
 await expect(directory.getByRole('alert')).toContainText('部分開票資料載入失敗');
 await directory.getByRole('searchbox').fill('蔣萬安');
 await directory.locator('details').first().locator('summary').click();
 await expect(directory.locator('details[open]').getByText('本選區開票快照載入失敗，請重新整理。',{exact:true})).toBeVisible();
 await directory.getByRole('searchbox').fill('新北市');
 await directory.locator('details').first().locator('summary').click();
 await expect(directory.getByRole('link',{name:'中選會開票來源'}).first()).toBeVisible();
});

test('pledge search preserves English s and ignores spacing inside names',async({page})=>{
 await page.goto('/pledges');
 const search = page.getByRole('searchbox',{name:'姓名／政見關鍵字'});
 const name = await page.locator('.archive-list-person h2').first().textContent();
 expect(name).toBeTruthy();
 await search.fill(name!.split('').join(' '));
 await expect(page.locator('.archive-list-person h2').filter({hasText:name!}).first()).toBeVisible();
 await search.fill('sss');
 await expect(page.getByText('940 筆參選政見')).toHaveCount(0);
});

test('empty legislative coverage renders missing values rather than zero',async({page})=>{
 await page.goto('/legislative-work?q='+encodeURIComponent('游錫堃'));
 const row=page.locator('.archive-work-row');
 await expect(row).toHaveCount(1);
 await expect(row.locator('.archive-work-votes strong')).toHaveText('—');
 await expect(row.locator('.archive-work-questions strong')).toHaveText('— / —');
 await expect(row.locator('.archive-work-attendance')).toContainText('請假 —');
});
test('trailing slash does not hide mobile election onboarding',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto('/elections/explore/');
 await expect(page.locator('[data-voting-region-onboarding]')).toBeVisible();
});
test('mobile carousel arrow navigation keeps the active theme and focused link consistent',async({page})=>{
 await page.setViewportSize({width:390,height:900});
 await page.goto('/');
 const deck=page.locator('.archive-carousel');
 await deck.focus();
 await page.keyboard.press('ArrowRight');
 await expect(page.getByRole('button',{name:'切換到 政見追蹤'})).toHaveAttribute('aria-current','true');
 const link=page.getByRole('link',{name:'進入政見追蹤'});
 await link.focus();
 await link.press('ArrowRight');
 await expect(link).toBeFocused();
 await link.press('Enter');
 await expect(page).toHaveURL(/\/pledges$/);
});


test('pledge directory loads only requested county text and defers the full-text index',async({page})=>{
 const downloads:string[]=[];page.on('request',r=>downloads.push(r.url()));
 await page.goto('/pledges');
 const search=page.getByRole('searchbox',{name:'姓名／政見關鍵字'});
 await expect(page.getByText('940 筆參選政見')).toBeVisible();
 expect(downloads.some(x=>x.includes('/gazettes/20261206/')||x.includes('platforms-20261206-'))).toBe(false);
 // Use the default first text-bearing record; all text shards are checked against the source in the build script.
 const textRow=page.locator('article').filter({has:page.locator('.archive-list-person h2',{hasText:'王美惠'})});
 await textRow.locator('summary').click();
 await expect(textRow.getByRole('link',{name:'官方公報原頁'})).toBeVisible();
 await expect(textRow.getByText('串聯河川',{exact:false})).toBeVisible();
 await expect.poll(()=>downloads.filter(x=>x.includes('/gazettes/20261206/')).length).toBe(1);
 expect(downloads.some(x=>x.includes('platforms-20261206-'))).toBe(false);
 await search.fill('串聯河川');
 await expect(page.locator('.archive-list-person h2').filter({hasText:'王美惠'})).toBeVisible();
 await expect.poll(()=>downloads.some(x=>x.includes('platforms-20261206-'))).toBe(true);
});


test('incomplete or malformed county response can be retried until reviewed text renders',async({page})=>{
 let attempts=0;
 await page.route('**/gazettes/20261206/10020.json',async route=>{
  attempts++;
  if(attempts===1)return route.fulfill({json:{}});
  if(attempts===2)return route.fulfill({json:{'2026-10020-mayor':{'4':{kind:'summary'}}}});
  return route.continue();
 });
 await page.goto('/pledges');
 const row=page.locator('article').filter({has:page.locator('.archive-list-person h2',{hasText:'王美惠'})});
 await row.locator('summary').click();
 await expect(row.getByRole('alert')).toContainText('公報文字載入失敗');
 await row.getByRole('button',{name:'重試',exact:true}).click();
 await expect.poll(()=>attempts).toBe(2);
 await expect(row.getByRole('alert')).toContainText('公報文字載入失敗');
 await row.getByRole('button',{name:'重試',exact:true}).click();
 await expect(row.getByText('串聯河川',{exact:false})).toBeVisible();
 expect(attempts).toBe(3);
});


for(const width of [1440,390]){
 test(`existing identity and current candidacy remain distinct at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/pledges?q='+encodeURIComponent('陳詩薇'));
  const row=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name:'陳詩薇',exact:true})});
  await expect(row).toHaveCount(1);
  await row.getByText('展開政見',{exact:true}).click();
  await expect(row.getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toBeVisible();
  await expect(row.getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveCount(0);
  await expect(row.getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toHaveAttribute('href','/people/c08b622d-697a-495e-8394-fad87f0d3577');
  await row.getByRole('checkbox').check();
  await page.getByRole('searchbox',{name:'姓名／政見關鍵字'}).fill('蔣萬安');
  const precise=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name:'蔣萬安',exact:true})});
  await precise.getByText('展開政見',{exact:true}).click();
  await expect(precise.getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveAttribute('href',/^\/people\/[0-9a-f-]+#candidacies$/);
  await precise.getByRole('checkbox').check();
  await page.getByRole('button',{name:'比較 (2/3)'}).click();
  await expect(page.locator('.archive-compare-card').getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveCount(1);
  await expect(page.locator('.archive-compare-card').getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toHaveAttribute('href','/people/c08b622d-697a-495e-8394-fad87f0d3577');
  await page.goto('/pledges?q='+encodeURIComponent('陳麒翔'));
  const unresolved=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name:'陳麒翔',exact:true})});
  await unresolved.getByText('展開政見',{exact:true}).click();
  await expect(unresolved.getByText('尚無可確認的公開人物連結。')).toBeVisible();
  await expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

for(const width of [1440,390]){
 test(`phase5 official historical match and held identities at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  for(const [name,id] of [['林世明','889c240b-2d04-4395-ab42-c0d3cbd2de50'],['陳薈茗','4b4812c0-4c32-47c6-a057-33a9a2727f32'],['余柷青','0116ab79-0568-4a09-a737-39946750c464']]){
   await page.goto('/pledges?q='+encodeURIComponent(name));
   const row=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name,exact:true})});
   await expect(row).toHaveCount(1);
   await row.getByText('展開政見',{exact:true}).click();
   await expect(row.getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toHaveAttribute('href','/people/'+id);
   await expect(row.getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveCount(0);
  }
  for(const name of ['黃鈺婷','何秀英','黃鈺惠']){
   await page.goto('/pledges?q='+encodeURIComponent(name));
   const row=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name,exact:true})});
   await expect(row).toHaveCount(1);
   await row.getByText('展開政見',{exact:true}).click();
   await expect(row.getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toHaveCount(0);
   await expect(row.getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveCount(0);
  }
  await expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });
}

for(const width of [1440,390]){
 test(`phase6 same-election nominee source links at ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  for(const [name,id] of [['郭品辰','84fadbc2-0817-481b-9d07-da5bb738a32a'],['沈震南','72500c5a-2142-450f-8412-a5820318da3e']]){
   await page.goto('/pledges?q='+encodeURIComponent(name));
   const row=page.locator('.archive-panel article').filter({has:page.getByRole('heading',{name,exact:true})});
   await expect(row).toHaveCount(1);
   await row.getByText('展開政見',{exact:true}).click();
   await expect(row.getByRole('link',{name:'查看既有人物資料（尚未連結 2026 參選紀錄）'})).toHaveAttribute('href','/people/'+id);
   await expect(row.getByRole('link',{name:'人物參選紀錄',exact:true})).toHaveCount(0);
  }
 });
}
