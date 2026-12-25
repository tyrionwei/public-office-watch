import {expect,test} from '@playwright/test';
import {startPersonClaimFixture} from './fixtures/person-claim-isolation/server.mjs';
test.describe.configure({timeout:120_000});
let fixture:Awaited<ReturnType<typeof startPersonClaimFixture>>;
const personId='00000000-0000-0000-0000-000000000001';
const withdrawnPersonId='00000000-0000-0000-0000-000000000002';
const distinctNameTwin='00000000-0000-0000-0000-000000000003';
const source='https://judgment.judicial.gov.tw/fixture/';
const claims=['A','B'].map((key,i)=>({claim_id:'claim-'+key,person_id:personId,claim_type:'legal_case',claim_value:'合成法院紀錄 CASE-'+key,claim_json:{caseNumber:'CASE-'+key,judgmentDate:key==='B'?null:'2026-01-0'+(i+1)},confidence_level:'A',review_score:90,source_name:'合成法院來源',source_url:source+key,observed_at:'2026-01-03',updated_at:'2026-01-03'}));
const profileClaims=[
 ...claims,
 {...claims[0],claim_id:'claim-withdrawn'},
 {...claims[0],claim_id:'claim-substituted',source_url:source+'new-source'},
 {...claims[0],claim_id:'claim-low-score',review_score:69},
 {...claims[0],claim_id:'claim-low-confidence',confidence_level:'C'},
 {...claims[0],claim_id:'claim-wrong-person',person_id:distinctNameTwin},
 {...claims[0],claim_id:'claim-port',source_url:'https://judgment.judicial.gov.tw:443/fixture/port'},
];
const refs=profileClaims.filter(c=>c.claim_id!=='claim-withdrawn').map(c=>({claim_id:c.claim_id,person_id:c.person_id,source_url:c.claim_id==='claim-substituted'?source+'old-source':c.source_url}));
const people=Array.from({length:25},(_,index)=>({
 person_id:'00000000-0000-0000-0000-'+String(index+1).padStart(12,'0'),
 person_name:index===0||index===2?'合成測試人物':index===1?'已撤回測試人物':'合成人物 '+(index+1),
 record_count:index===0?2:1,matched_count:index===0?2:1,latest_judgment_date:index===0?'2026-01-01':null,
 total_people:25,total_matching_records:26,
}));

const summaryPeople = [
 {person_id:personId,person_name:'合成司法甲',party:'測試黨甲',district:'臺北市第1選區',record_count:3,records:[0,1,2].map((n)=>{
   const url=source+'summary-a-'+n;
   return {claim_id:'00000000-0000-4000-8000-'+String(101+n).padStart(12,'0'),person_id:personId,claim_type:'legal_case',claim_value:'合成法院紀錄',claim_json:{recordType:'criminal',caseStage:n===0?'criminal_judgment_final':n===1?'acquitted_final':'criminal_judgment',caseNumber:'SUMMARY-A-'+n,judgmentDate:'2026-01-01',...(n===0?{judgmentDisposition:{version:1,section:'主文',reviewStatus:'reviewed',personId,sourceUrl:url,text:'甲犯傷害罪，處有期徒刑六月。',result:'guilty'}}:{})},confidence_level:'A',review_score:100,source_url:url};
 })},
 {person_id:withdrawnPersonId,person_name:'合成司法乙',party:'測試黨乙',district:'臺南市第2選區',record_count:2,records:[0,1].map(n=>({claim_id:'00000000-0000-4000-8000-'+String(201+n).padStart(12,'0'),person_id:withdrawnPersonId,claim_type:'legal_case',claim_value:'合成法院紀錄',claim_json:{recordType:'criminal',caseStage:'acquitted_final',caseNumber:'SUMMARY-B-'+n},confidence_level:'A',review_score:100,source_url:source+'summary-b-'+n}))},
 {person_id:distinctNameTwin,person_name:'合成司法甲',party:null,district:'不分區',record_count:1,records:[{claim_id:'00000000-0000-4000-8000-000000000301',person_id:distinctNameTwin,claim_type:'legal_case',claim_value:'合成法院紀錄',claim_json:{recordType:'criminal',caseStage:'indicted',caseNumber:'SUMMARY-C'},confidence_level:'A',review_score:100,source_url:source+'summary-c'}]},
];

test.beforeAll(async()=>{
 fixture=await startPersonClaimFixture([{
  name:'archive-justice-synthetic-public-provider',
  enforce:'pre',
  resolveId(id:string,importer?:string){return id==='../lib/publicData'&&/\/src\/pages\/(?:ArchiveJusticePage|JudicialSummaryPage)\.tsx$/.test(importer?.replaceAll('\\','/')??'')?'\0archive-justice-fixture':undefined},
  load(id:string){if(id!=='\0archive-justice-fixture')return;return `
    let loads=0,errorAttempts=0,partialWithdrawal=false,removedPerson=false,removedCase=false,withdrawnProfileLoads=0,recoverMode=false,recoverRefs=0,recoverProfiles=0;
    const people=${JSON.stringify(people)},refs=${JSON.stringify(refs)},summaryPeople=${JSON.stringify(summaryPeople)};
    const summaryMode=new URLSearchParams(location.search).get('summary');
    export const publicDataProvider={
     loadJudicialPeopleDirectory:(q,page,size)=>{
       partialWithdrawal=q==='CASE-B';recoverMode=q==='RECOVER';
       if(q==='SLOW')return new Promise(resolve=>{window.__justiceResolveSlow=()=>resolve([{...people[1],total_people:1,total_matching_records:1}])});
       if(q==='ERROR'&&errorAttempts++===0)throw new Error('synthetic synchronous directory error');
       if(q==='ERROR')return Promise.resolve([{...people[0],record_count:1,matched_count:1,total_people:1,total_matching_records:1}]);
       if(q==='STALE')return Promise.resolve([{...people[0],record_count:2,matched_count:1,total_people:1,total_matching_records:1}]);
       if(q==='RECOVER')return Promise.resolve([{...people[0],record_count:recoverRefs===1?1:2,matched_count:1,total_people:1,total_matching_records:1}]);
       if(q==='CASE-B')return Promise.resolve(removedCase?[]:[{...people[0],matched_count:1,total_people:1,total_matching_records:1}]);
       const current=people.filter(p=>!removedPerson||p.person_id!==${JSON.stringify(withdrawnPersonId)}).map(p=>removedCase&&p.person_id===${JSON.stringify(personId)}?{...p,record_count:1,matched_count:1}:p);
       const filtered=q?current.filter(p=>p.person_name.includes(q)):current;
       return Promise.resolve(filtered.slice((page-1)*size,page*size+1).map(p=>({...p,total_people:filtered.length,total_matching_records:filtered.reduce((n,r)=>n+r.matched_count,0)})));
     },
     loadJudicialPersonRecords:async(id)=>{
       if(summaryMode==='1')return (summaryPeople.find(p=>p.person_id===id)?.records??[]).map(({claim_id,person_id,source_url})=>({claim_id,person_id,source_url}));
       if(id===${JSON.stringify(withdrawnPersonId)}){removedPerson=true;return [];}
       if(recoverMode){return refs.filter(r=>r.claim_id==='claim-A'||(recoverRefs>0&&r.claim_id==='claim-B')).map(r=>({...r,person_id:${JSON.stringify(personId)}})).slice(0,++recoverRefs===1?1:2);}
       if(partialWithdrawal)removedCase=true;
       return refs.filter(r=>!removedCase||r.claim_id!=='claim-B');
     },
     searchPublicRecords:async()=>[{id:'person:${personId}',type:'person',title:'合成測試人物',subtitle:'合成資料',href:${JSON.stringify('/people/'+personId)}}],
     loadPersonProfiles:async(ids)=>{
       if(summaryMode==='1')return summaryPeople.filter(p=>ids.includes(p.person_id)).map(p=>({person:{person_id:p.person_id,name:p.person_name,party:p.party,district:p.district},public_claims:p.records.map(c=>({...c,source_name:'合成來源',observed_at:null,updated_at:'2026-01-01'}))}));
       if(ids[0]===${JSON.stringify(withdrawnPersonId)}){
         if(withdrawnProfileLoads++===0)throw new Error('withdrawn profile load failed');
         return [{person:{person_id:ids[0],name:'已撤回測試人物'},public_claims:[]}];
       }
       if(recoverMode){
         if(recoverProfiles++===0)return [];
         const current=${JSON.stringify(claims)}.map(c=>c.claim_id==='claim-A'?{...c,claim_json:{...c.claim_json,caseNumber:'RECOVER'}}:c);
         return [{person:{person_id:${JSON.stringify(personId)},name:'合成測試人物'},public_claims:current}];
       }
       loads++;if(loads===1)throw new Error('synthetic temporary failure');
       return [{person:{person_id:${JSON.stringify(personId)},name:'合成測試人物'},public_claims:${JSON.stringify(profileClaims)}}]
     }
    };
    if(summaryMode==='1')publicDataProvider.loadJudicialPeopleSummary=async()=>({people:summaryPeople,total_people:3,total_records:6});
    if(summaryMode==='unavailable')publicDataProvider.loadJudicialPeopleSummary=async()=>{throw new Error('synthetic unavailable summary');};
  `;}
 }]);
});
test.afterAll(async()=>{await fixture?.close()});
test('directory groups people before pagination, loads only reviewed records, and separates fallback search',async({page})=>{
 await page.goto(fixture.origin+'/justice');
 const directory=page.getByRole('region',{name:'收錄司法紀錄的人物'});
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(24);
 await expect(directory.getByRole('status')).toContainText('共 25 人 · 26 筆公開法院紀錄');
 const first=directory.locator('[data-judicial-person="'+personId+'"]');
 await expect(first).toHaveCount(1);
 await expect(first).toContainText('收錄 2 筆法院紀錄');
 await expect(directory.locator('[data-judicial-person="'+distinctNameTwin+'"]')).toHaveCount(1);
 await expect(directory.getByText('一般人物查詢（不代表該人物有司法紀錄）。')).toHaveCount(0);
 await directory.getByRole('button',{name:'下一頁'}).click();
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(1);
 await expect(first).toHaveCount(0);
 await expect(directory.getByRole('button',{name:'下一頁'})).toBeDisabled();
 await directory.getByRole('button',{name:'上一頁'}).click();
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(24);

 await first.getByRole('button',{name:/查看司法紀錄/}).click();
 const record=page.getByRole('region',{name:'人物司法紀錄查詢結果'});
 await expect(record.getByRole('alert')).toContainText('公開紀錄載入失敗');
 await record.getByRole('button',{name:'重試紀錄'}).click();
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(2);
 const detailB=record.locator('[data-judicial-claim="claim-B"]');
 await expect(detailB.locator('summary')).toContainText('CASE-B');
 await expect(detailB.locator('summary')).toContainText('裁判日期未收錄');
 await expect(detailB.locator('summary')).not.toContainText('2026-01-03');
 await detailB.locator('summary').click();
 await expect(detailB.locator('a[href="'+source+'B"]')).toBeVisible();
 for(const id of ['claim-withdrawn','claim-substituted','claim-low-score','claim-low-confidence','claim-wrong-person','claim-port'])
   await expect(record.locator('[data-judicial-claim="'+id+'"]')).toHaveCount(0);

 await directory.locator('[data-judicial-person="'+withdrawnPersonId+'"]').getByRole('button',{name:/查看司法紀錄/}).click();
 // Authoritative refs=[] must invalidate the directory even when the profile fails.
 await expect(record.getByRole('alert')).toContainText('公開紀錄載入失敗');
 await expect(directory.locator('[data-judicial-person="'+withdrawnPersonId+'"]')).toHaveCount(0);
 await expect(directory.getByRole('status')).toContainText('共 24 人');
 await record.getByRole('button',{name:'重試紀錄'}).click();
 await expect(record).toContainText('本站尚未收錄可公開的法院紀錄，不代表沒有司法紀錄。');
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(0);

 const search=page.getByRole('searchbox',{name:'搜尋人物姓名或案號'});
 await search.fill('SLOW');
 await expect.poll(()=>page.evaluate(()=>typeof (window as unknown as {__justiceResolveSlow?:()=>void}).__justiceResolveSlow)).toBe('function');
 await search.fill('CASE-B');
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(1);
 await page.evaluate(()=>(window as unknown as {__justiceResolveSlow:()=>void}).__justiceResolveSlow());
 await expect(first).toHaveCount(1);
 await expect(directory.getByRole('status')).toContainText('共 1 人 · 1 筆符合搜尋的法院紀錄');
 await expect(first).toContainText('收錄 2 筆法院紀錄');
 await expect(first).toContainText('本次符合 1 筆');
 await expect(record).toHaveCount(0);
 await first.getByRole('button',{name:/查看司法紀錄/}).click();
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(1);
 await expect(record.locator('[data-judicial-claim="claim-A"]')).toHaveCount(1);
 await expect(record.locator('[data-judicial-claim="claim-B"]')).toHaveCount(0);
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(0);
 await expect(directory.getByRole('status')).toContainText('本站未收錄符合條件');

 await search.fill('ERROR');
 await expect(directory.getByRole('status')).toContainText('司法索引暫時無法載入');
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(0);
 await expect(page.getByText('一般人物查詢（不代表該人物有司法紀錄）。')).toBeVisible();
 await page.locator('button').filter({hasText:'合成資料'}).click();
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(1);
 await directory.getByRole('button',{name:'重試司法索引'}).click();
 await expect(first).toHaveCount(1);
 await expect(first).toContainText('收錄 1 筆法院紀錄');
 await expect(record).toHaveCount(0);
 await expect(page.getByText('一般人物查詢（不代表該人物有司法紀錄）。')).toHaveCount(0);

 // A persistently stale directory must not re-associate a withdrawn claim.
 await search.fill('STALE');
 await expect(first).toContainText('收錄 2 筆法院紀錄');
 await first.getByRole('button',{name:/查看司法紀錄/}).click();
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(1);
 await expect(directory.getByRole('status')).toContainText('司法索引暫時無法載入');
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(0);
 await search.fill('STALE ');
 await expect(directory.getByRole('status')).toContainText('司法索引暫時無法載入');
 await directory.getByRole('button',{name:'重試司法索引'}).click();
 await expect(directory.getByRole('status')).toContainText('司法索引暫時無法載入');
 await expect(directory.locator('[data-judicial-person]')).toHaveCount(0);

 // Directory must be allowed to recover after a newer authoritative reference
 // read even if the first public profile was missing.
 await search.fill('RECOVER');
 await expect(first).toContainText('收錄 2 筆法院紀錄');
 await first.getByRole('button',{name:/查看司法紀錄/}).click();
 await expect(record.getByRole('alert')).toContainText('目前無法取得該人物公開資料');
 await expect(first).toContainText('收錄 1 筆法院紀錄');
 await record.getByRole('button',{name:'重試紀錄'}).click();
 await expect(record.locator('[data-judicial-claim]')).toHaveCount(2);
 await expect(first).toContainText('收錄 2 筆法院紀錄');
 await expect(page.getByText('一般人物查詢（不代表該人物有司法紀錄）。')).toHaveCount(0);
});

test('summary directory sorts complete records, filters same matching record, and preserves exact details', async ({page})=>{
  for(const width of [1440,390]){
    await page.setViewportSize({width,height:900});
    await page.goto(fixture.origin+'/justice?summary=1');
    const directory=page.getByRole('region',{name:'收錄司法紀錄的人物'});
    const rows=directory.locator('[data-judicial-person]');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toHaveAttribute('data-judicial-person',personId);
    await expect(rows.first().locator('[data-judicial-record-count]')).toHaveAttribute('data-judicial-record-count','3');
    await expect(rows.first().locator('[data-judicial-outcome="final|guilty|false"]')).toBeVisible();
    await expect(rows.first().locator('[data-judicial-outcome="final|acquitted|false"]')).toBeVisible();
    await page.locator('[data-judicial-filter="party"]').selectOption(JSON.stringify('測試黨乙'));
    await page.locator('[data-judicial-filter="city"]').selectOption(JSON.stringify('臺南市'));
    await expect(rows).toHaveCount(1);await expect(rows.first()).toHaveAttribute('data-judicial-person',withdrawnPersonId);
    await page.getByRole('button',{name:'清除篩選'}).click();
    await page.getByRole('searchbox',{name:'搜尋姓名／案號'}).fill('SUMMARY-A-1');
    await page.locator('[data-judicial-filter="outcome"]').selectOption('final|guilty|false');
    await expect(rows).toHaveCount(0);
    await page.locator('[data-judicial-filter="outcome"]').selectOption('final|acquitted|false');
    await expect(rows).toHaveCount(1);await expect(rows.first().locator('[data-judicial-matched-count]')).toHaveAttribute('data-judicial-matched-count','1');
    await rows.first().getByRole('button',{name:/查看司法紀錄/}).click();
    const records=page.getByRole('region',{name:'人物司法紀錄查詢結果'}).locator('[data-judicial-claim]');
    await expect(records).toHaveCount(3);
    await records.first().locator('summary').click();
    await expect(records.first().locator('a[href="'+source+'summary-a-0"]')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  }
  await page.goto(fixture.origin+'/justice?summary=unavailable');
  await expect(page.getByText('司法摘要索引暫時無法取得；未顯示未核結果。')).toBeVisible();
  await expect(page.locator('[data-judicial-person]')).toHaveCount(0);
  await page.getByRole('button',{name:'使用原有索引（不含新篩選與結果摘要）'}).click();
  await expect(page.locator('[data-judicial-person]')).toHaveCount(24);
});
