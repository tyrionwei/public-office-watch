
import {expect,test} from '@playwright/test';
import {startPersonClaimFixture} from './fixtures/person-claim-isolation/server.mjs';
// Each fixture cold-starts an isolated Vite process; keep assertions unchanged.
test.describe.configure({ timeout: 120_000 });
let fixture:Awaited<ReturnType<typeof startPersonClaimFixture>>;
const personId='00000000-0000-0000-0000-000000000001';
const source='https://judgment.judicial.gov.tw/fixture/';
const rows=['A','B','withdrawn'].map((key,i)=>({claim_id:'claim-'+key,person_id:personId,person_name:'合成測試人物',source_url:source+key,case_number:('CASE-'+key) as string|null,judgment_date:(key==='B'?null:'2026-01-0'+(i+1)),case_stage:'criminal_judgment_first_instance',observed_at:'2026-01-03'}));
rows.push({claim_id:'claim-no-number',person_id:personId,person_name:'測試司法人物',source_url:source+'no-number',case_number:null,judgment_date:null,case_stage:'criminal_judgment_final',observed_at:'2026-01-03'});
const claims=rows.slice(0,2).map(r=>({claim_id:r.claim_id,person_id:personId,claim_type:'legal_case',claim_value:'合成法院紀錄 '+r.case_number,claim_json:{caseNumber:r.case_number,judgmentDate:r.judgment_date},confidence_level:'A',review_score:90,source_name:'合成法院來源',source_url:r.source_url,observed_at:r.observed_at,updated_at:r.observed_at}));
test.beforeAll(async()=>{
 fixture=await startPersonClaimFixture([{
  name:'archive-justice-synthetic-public-provider',
  enforce:'pre',
  resolveId(id:string,importer?:string){return id==='../lib/publicData'&&importer?.replaceAll('\\','/').endsWith('/src/pages/ArchiveJusticePage.tsx')?'\0archive-justice-fixture':undefined},
  load(id:string){if(id!=='\0archive-justice-fixture')return;return `
    let loads=0;
    export const publicDataProvider={
     loadJudicialDirectory:async()=>${JSON.stringify(rows)},
     searchPublicRecords:async()=>[{id:'person:\u0024{personId}',type:'person',title:'合成測試人物',subtitle:'合成資料',href:${JSON.stringify('/people/'+personId)}}],
     loadPersonProfiles:async()=>{loads++;if(loads===1)throw new Error('synthetic temporary failure');return [{person:{person_id:${JSON.stringify(personId)},name:'合成測試人物'},public_claims:${JSON.stringify(claims)}}]}
    };
  `;}
 }]);
});
test.afterAll(async()=>{await fixture?.close()});
test('judicial directory opens exact case, retries failed detail, and distinguishes withdrawn claims',async({page})=>{
 await page.goto(fixture.origin+'/justice');
 await expect(page.getByText('CASE-B',{exact:false})).toBeVisible();
 await expect(page.getByText('一審刑事判決',{exact:false}).first()).toBeVisible();
 const noNumber=page.locator('article').filter({has:page.locator('a[href="'+source+'no-number"]')});
 await expect(noNumber.getByText('刑事判決（確定）',{exact:false})).toBeVisible();
 await expect(noNumber).not.toContainText('2026-01-03');
 const row=page.locator('article').filter({hasText:'CASE-B'});
 await row.getByRole('button',{name:'查看紀錄',exact:true}).click();
 const record=page.getByRole('region',{name:'選取的司法紀錄'});
 await expect(record.getByRole('alert')).toContainText('公開紀錄載入失敗');
 await record.getByRole('button',{name:'重試紀錄'}).click();
 await expect(record.locator('details[open]')).toHaveCount(1);
 await expect(record.locator('details[open] summary')).toContainText('裁判日期未收錄');
 await expect(record.locator('details[open] summary')).not.toContainText('2026-01-03');
 await expect(record.locator('a[href="'+source+'B"]')).toBeVisible();
 await expect(record.locator('a[href="'+source+'A"]')).toHaveCount(0);
 await page.locator('article').filter({hasText:'CASE-withdrawn'}).getByRole('button',{name:'查看紀錄',exact:true}).click();
 await expect(record).toContainText('所選紀錄目前已不在可公開審核資料中。');
 await expect(record.locator('details')).toHaveCount(0);
 await record.getByRole('button',{name:'查看此人物全部公開法院紀錄'}).click();
 await expect(record.locator('details')).toHaveCount(2);
 await page.getByRole('searchbox',{name:'搜尋人物姓名或案號'}).fill('合成測試人物');
 await page.locator('button').filter({hasText:'合成資料'}).click();
 await expect(record.locator('details')).toHaveCount(2);
});
