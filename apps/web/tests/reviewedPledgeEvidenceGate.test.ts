import {createHash} from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {reviewedPledgeClaimMatches,reviewedPledgeDisplayMatches,reviewedPledgeLinks,reviewedActionBindingsMatch} from '../src/components/reviewedPledgeEvidenceGate.ts';
import type {PublicPersonClaim} from '../src/types/publicViews';
import data from '../src/data/reviewed-wu-pledge-evidence.json' with {type:'json'};
type MutableActionRow=Record<string,unknown>&{eventId?:string;billNo?:string};
type ActionFixture={personId:string;term:number;session:number;speeches:MutableActionRow[];bills:MutableActionRow[]};
type ProjectionFixture=typeof data;
const claim:PublicPersonClaim={
  claim_id:data.claimId,person_id:data.personId,claim_type:'platform',claim_value:data.originalText,
  source_url:data.cecUrl,source_name:'CEC',review_score:100,confidence_level:'A',observed_at:null,updated_at:'2026-12-24T00:00:00Z',
  claim_json:{platformText:data.originalText,items:data.rawItems,electionContext:{candidateId:data.candidateId,raceId:data.raceId,electionId:data.electionId},sourceDocument:{url:data.cecUrl,sha256:data.cecSha256,page:2},contentSplit:{reviewStatus:'reviewed'}},
};
test('exact original claim+person+election+source+30 items, reject any mismatch',()=>{
  assert(reviewedPledgeClaimMatches(claim,data.rawItems));
  assert(reviewedPledgeClaimMatches({...claim,candidate_id:data.candidateId},data.rawItems));
  for(const altered of [
    {...claim,claim_value:'changed original'},{...claim,claim_json:{...claim.claim_json,platformText:'changed original'}},{...claim,person_id:'different'},{...claim,claim_id:'different'},{...claim,candidate_id:'different'},{...claim,source_url:null},
    {...claim,claim_json:{...claim.claim_json,electionContext:{candidateId:data.candidateId,raceId:'different',electionId:data.electionId}}},
    {...claim,claim_json:{...claim.claim_json,sourceDocument:{url:data.cecUrl,sha256:'different',page:2}}},
    {...claim,claim_json:{...claim.claim_json,sourceDocument:{url:data.cecUrl,sha256:data.cecSha256,page:1}}},
    {...claim,claim_json:{...claim.claim_json,contentSplit:{reviewStatus:'auto_approved'}}},
    {...claim,claim_json:{...claim.claim_json,items:[...data.rawItems].reverse()}},
  ])assert(!reviewedPledgeClaimMatches(altered,data.rawItems));
  assert(!reviewedPledgeClaimMatches(claim,[...data.rawItems].reverse()));
  assert(!reviewedPledgeDisplayMatches(data.rawItems.slice(0,29))); assert(!reviewedPledgeDisplayMatches(new Array(30)));
  assert(!reviewedPledgeDisplayMatches([...data.rawItems.slice(0,10),'changed',...data.rawItems.slice(11)]));
});
test('11 positive pledge items, 29 distinct links / 26 unique canonical actions',()=>{
  const indexes=Array.from({length:30},(_,i)=>i+1).filter(n=>reviewedPledgeLinks(n).length);
  assert.deepEqual(indexes,[7,8,11,15,16,18,24,25,26,27,28]);
  assert.equal(indexes.flatMap(reviewedPledgeLinks).length,29);
  assert.equal(new Set(indexes.flatMap(reviewedPledgeLinks).map(l=>l.id)).size,26);
  assert.equal(reviewedPledgeLinks(7).length,3);
  assert.equal(reviewedPledgeLinks(8).length,1);
  assert.equal(reviewedPledgeLinks(23).length,0);
  assert(!reviewedPledgeLinks(26).some(l=>l.id==='202110259310000'));
  assert(reviewedPledgeLinks(25).every(l=>l.relation==='partial'));
  assert(reviewedPledgeLinks(11).every(l=>l.relation==='direct'));assert.equal(reviewedPledgeLinks(10).length,0);
});
test('canonical action binding fails on altered identity, role, source, date or missing record',()=>{
  const p:ActionFixture=JSON.parse(fs.readFileSync(new URL('../public/legislative-actions/v1/session-6/'+data.personId+'.json',import.meta.url),'utf8'));
  assert(reviewedActionBindingsMatch(p)); const dateEqual=structuredClone(p);dateEqual.bills.find((s)=>s.billNo==='202110254220000')!.originalPrintedDate='2026-11-18';assert(reviewedActionBindingsMatch(dateEqual));
  for(const mutate of [
    (x:ActionFixture)=>{x.personId='other'},(x:ActionFixture)=>{x.speeches.find((s)=>s.eventId==='speech:171186')!.rawName='other'},(x:ActionFixture)=>{x.speeches.find((s)=>s.eventId==='speech:171186')!.timeStart='09:00:00'},(x:ActionFixture)=>{x.speeches.push(x.speeches.find((s)=>s.eventId==='speech:171186')!)},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110248770000')!.officialName='other'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110248770000')!.statusRetrievalDate='2026-12-24'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110259490000')!.statusAtRetrieval='交付審查'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110254220000')!.originalPrintedDate='2026-11-17'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110248770000')!.proposalFilingDate='2026-11-04'},(x:ActionFixture)=>{x.term=10},
    (x:ActionFixture)=>{x.speeches.find((s)=>s.eventId==='speech:171186')!.date='2026-10-07'},
    (x:ActionFixture)=>{x.speeches.find((s)=>s.eventId==='speech:171186')!.video='https://example.invalid'},
    (x:ActionFixture)=>{x.speeches=x.speeches.filter((s)=>s.eventId!=='speech:171186')},
    (x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110248770000')!.role='cosignatory'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110254220000')!.role='proposer'},(x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110254220000')!.originalPdf='https://example.invalid'},
    (x:ActionFixture)=>{x.bills.find((s)=>s.billNo==='202110248770000')!.originalDoc='https://example.invalid'},
  ]){const clone=structuredClone(p);mutate(clone);assert(!reviewedActionBindingsMatch(clone))}
});

test('independent reviewed action map and original document provenance stay fixed',()=>{
  assert.deepEqual(data.links.map(l=>[l.n,l.id,l.relation]),[
 [7,'202110243360000','partial'],[7,'202110248660000','partial'],[7,'202110250370000','partial'],
 [8,'202110254180000','partial'],[11,'speech:171186','direct'],[11,'202110254220000','direct'],
 [15,'speech:171880','direct'],[15,'speech:171763','partial'],[16,'speech:171880','direct'],[18,'202110259620000','partial'],
 [24,'speech:171186','direct'],[24,'202110248770000','partial'],[24,'202110249350000','partial'],
 [24,'202110243340000','partial'],[24,'202110248650000','partial'],[24,'202110243350000','partial'],[24,'202110243590000','partial'],[24,'202110248640000','partial'],
 [25,'speech:172126','partial'],[26,'speech:171350','direct'],[26,'speech:172126','direct'],
 [26,'202110243380000','partial'],[26,'202110243930000','partial'],[26,'202110252440000','partial'],[26,'202110259490000','partial'],
 [27,'speech:171713','partial'],[28,'202110254190000','direct'],[28,'202110234050000','partial'],[28,'202110243040000','partial'],
 ]);
  const pdf=data.links.find(l=>l.id==='202110248770000')!;
  assert.equal(pdf.sourceUrl,'https://ppg.ly.gov.tw/ppg/download/agenda1/02/pdf/11/06/06/LCEWA01_110606_00021.pdf#page=4');
  assert.equal(pdf.printedDate,'2026-11-04');
  const word=data.links.find(l=>l.id==='202110249350000')!;
  assert.equal(word.sourceUrl,'https://ppg.ly.gov.tw/ppg/download/agenda1/02/word/11/06/06/LCEWA01_110606_00549.doc');
  assert.equal(word.printedDate,'2026-11-06');
});
 test('immutable reviewed source projection pins all official URLs, source hashes, locators, and official source hashes',()=>assert.equal(createHash('sha256').update(fs.readFileSync(new URL('../src/data/reviewed-wu-pledge-evidence.json',import.meta.url))).digest('hex'),'fef54e17a5039812a2b0ee0452355507a47a6942f56de5321739d9476cda42e5'));

test('approved roles and policy groups, six downgrades excluded',()=>{
 assert.equal(data.coverage.verifiedBills,91);assert(!('matrixSha256' in data));assert(!('billMatrixSha256' in data));assert(!('substantiveReviewSha256' in data));
 const bills=data.links.filter(l=>l.kind==='bill');
 assert.equal(bills.length,20);assert.equal(bills.filter(l=>l.role==='proposer').length,2);
 assert.equal(bills.filter(l=>l.role==='cosignatory').length,18);
 assert.equal(bills.filter(l=>l.role==='cosignatory'&&l.relation==='direct').length,2);
 assert.deepEqual(data.groups.map(g=>[g.n,g.billIds]),[
 [7,['202110243360000','202110248660000','202110250370000']],
 [24,['202110248770000','202110243340000','202110248650000']],
 [24,['202110249350000','202110243350000','202110243590000','202110248640000']],
 [26,['202110243380000','202110243930000','202110252440000','202110259490000']],
 [28,['202110234050000','202110243040000']],
 ]);
 for(const id of ['202110243020000','202110243000000','202110243010000','202110255320000','202110246160000','202110266220000'])assert(!bills.some(l=>l.id===id));
 const cross=bills.find(l=>l.id==='202110243040000')!;assert.equal(cross.sourceUrl.endsWith('#page=3'),true);assert.equal(cross.roleSourcePage,2);
 assert(!data.links.some(l=>'rawPath' in l||'receipt' in l||'fulfillmentConclusion' in l)); assert(bills.every(l=>l.printedDateSourcePage===1&&l.printedDateSourceUrl===l.originalPdf+'#page=1'&&l.printedDateSourceSha256===l.roleSourceSha256));
});
test('public projection is recursively bounded to official HTTPS source hosts and excludes private receipt/path metadata',()=>{
 const hosts=new Set(['ppg.ly.gov.tw','ivod.ly.gov.tw','bulletin.cec.gov.tw','eebulletin.cec.gov.tw']);
 const fields=(value:object,allowed:string[])=>assert(Object.keys(value).every(k=>allowed.includes(k)),JSON.stringify(Object.keys(value)));
 function projection(value:ProjectionFixture){
   fields(value,['personId','claimId','candidateId','raceId','electionId','cecUrl','cecSha256','cecPage','rawItems','originalText','actionShardHash','coverage','links','groups']);
   fields(value.coverage,['verifiedClips','totalClips','verifiedBills','totalBills','positiveItems','uniqueActions','positiveLinks']);
   for(const l of value.links){const shared=['n','id','relation','titleZh','titleEn','summaryZh','summaryEn','kind','date','recordUrl','sourceUrl','sourceSha256','locatorZh','locatorEn'];fields(l,l.kind==='speech'?[...shared,'timeStart','timeEnd','videoUrl','sourceIndex']:[...shared,'role','printedDate','status','statusDate','originalDoc','originalPdf','roleSourceUrl','roleSourcePage','roleSourceSha256','printedDateSourcePage','printedDateSourceUrl','printedDateSourceSha256','groupId']);}
   for(const g of value.groups)fields(g,['id','n','titleZh','titleEn','type','billIds']);
   walk(value);
 }
 function walk(value:unknown,key=''){
  assert(!/(rawPath|receipt|private|internal|originalTextSource)/i.test(key),key);
  if(typeof value==='string'){
   assert(!/(?:^|[^A-Za-z])[A-Za-z]:[\\/]|\\\\[^\\]+\\|\/(?:home|Users|mnt|tmp|private)\/|file:\/\//i.test(value),'local path');
   if(/url$/i.test(key)||/^(originalDoc|originalPdf|sourceIndex)$/i.test(key)||/^https?:/i.test(value)){
    const url=new URL(value);assert.equal(url.protocol,'https:');assert(hosts.has(url.hostname));assert(!url.username&&!url.password&&!url.port);
   }
  }else if(Array.isArray(value))for(const v of value)walk(v,key);
  else if(value&&typeof value==='object')for(const [k,v] of Object.entries(value))walk(v,k);
 }
 projection(data);
 for(const mutate of [
   (v:ProjectionFixture)=>Object.assign(v,{receiptSha256:'abc'}),
   (v:ProjectionFixture)=>Object.assign(v.links[0],{misc:'unknown metadata'}),
   (v:ProjectionFixture)=>v.links[0].summaryEn=String.raw`C:\Users\name\file`,
   (v:ProjectionFixture)=>v.links[0].summaryEn=String.raw`\\server\share\file`,
   (v:ProjectionFixture)=>v.links[0].summaryEn='/home/name/private',
   (v:ProjectionFixture)=>v.links[0].summaryEn='file:///secret',
   (v:ProjectionFixture)=>v.links[0].sourceUrl='https://ppg.ly.gov.tw.example.invalid/file',
 ]){const changed=structuredClone(data);mutate(changed);assert.throws(()=>projection(changed));}
 const shard:ActionFixture=JSON.parse(fs.readFileSync(new URL('../public/legislative-actions/v1/session-6/'+data.personId+'.json',import.meta.url),'utf8'));
 assert.equal(shard.personId,data.personId);assert.equal(shard.term,11);assert.equal(shard.session,6);assert.equal(shard.bills.length,91);
 assert.equal(data.coverage.verifiedBills,shard.bills.length);assert.equal(data.coverage.totalBills,shard.bills.length);
 assert.equal(new Set(shard.bills.map((b)=>b.billNo)).size,91);
});
test('independently re-opened official printed-date page source: all accepted bill dates pinned',()=>{
 const expected=[
 ['202110243360000','2026-10-21'],['202110248660000','2026-11-04'],['202110250370000','2026-11-11'],
 ['202110254180000','2026-11-18'],['202110254220000','2026-11-18'],['202110259620000','2026-12-09'],
 ['202110248770000','2026-11-04'],['202110249350000','2026-11-06'],['202110243340000','2026-10-21'],
 ['202110248650000','2026-11-04'],['202110243350000','2026-10-21'],['202110243590000','2026-10-21'],
 ['202110248640000','2026-11-04'],['202110243380000','2026-10-21'],['202110243930000','2026-10-21'],
 ['202110252440000','2026-11-13'],['202110259490000','2026-12-09'],['202110254190000','2026-11-18'],
 ['202110234050000','2026-09-30'],['202110243040000','2026-10-28'],
 ];
 assert.deepEqual(data.links.filter(l=>l.kind==='bill').map(l=>[l.id,l.printedDate]),expected);
});