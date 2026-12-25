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
test.beforeAll(async()=>{
 fixture=await startPersonClaimFixture([{
  name:'archive-justice-synthetic-public-provider',
  enforce:'pre',
  resolveId(id:string,importer?:string){return id==='../lib/publicData'&&importer?.replaceAll('\\','/').endsWith('/src/pages/ArchiveJusticePage.tsx')?'\0archive-justice-fixture':undefined},
  load(id:string){if(id!=='\0archive-justice-fixture')return;return `
    let loads=0,errorAttempts=0,partialWithdrawal=false,removedPerson=false,removedCase=false,withdrawnProfileLoads=0,recoverMode=false,recoverRefs=0,recoverProfiles=0;
    const people=${JSON.stringify(people)},refs=${JSON.stringify(refs)};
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
       if(id===${JSON.stringify(withdrawnPersonId)}){removedPerson=true;return [];}
       if(recoverMode){return refs.filter(r=>r.claim_id==='claim-A'||(recoverRefs>0&&r.claim_id==='claim-B')).map(r=>({...r,person_id:${JSON.stringify(personId)}})).slice(0,++recoverRefs===1?1:2);}
       if(partialWithdrawal)removedCase=true;
       return refs.filter(r=>!removedCase||r.claim_id!=='claim-B');
     },
     searchPublicRecords:async()=>[{id:'person:${personId}',type:'person',title:'合成測試人物',subtitle:'合成資料',href:${JSON.stringify('/people/'+personId)}}],
     loadPersonProfiles:async(ids)=>{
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
