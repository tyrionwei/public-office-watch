import { legalRecordPresentation, legalCaseClassification, type LegalCaseStatus, type LegalJudgmentResult } from './legalRecordPresentation.ts';
import { reviewedScopedFinalConvictionV1 } from './reviewedScopedFinality.ts';
export type JudicialSummaryClaim = {
  claim_id:string; person_id:string; claim_type:'legal_case'; claim_value:string|null;
  claim_json:Record<string,unknown>; source_url:string; review_score:number; confidence_level:'A'|'B';
};
export type JudicialSummaryPerson = {
  person_id:string;person_name:string;party:string|null;district:string|null;
  record_count:number;records:JudicialSummaryClaim[];
};
export type JudicialSummarySnapshot = {people:JudicialSummaryPerson[];total_people:number;total_records:number};
const own=(x:object,k:string)=>Object.prototype.hasOwnProperty.call(x,k);
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const keys=(o:object,ks:string[])=>Object.keys(o).length===ks.length&&ks.every(k=>own(o,k));
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const count=(v:unknown,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0&&v<=max;
const nullableText=(v:unknown,max:number):v is string|null=>v===null||(typeof v==='string'&&v.length<=max);
export function officialCourtUrl(url:unknown):url is string {
  if(typeof url!=='string'||url.length>2000||!/^https:\/\/(?:[a-z0-9-]+\.)*judicial\.gov\.tw(?:[/?#]|$)/i.test(url))return false;
  try {const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='judicial.gov.tw'||u.hostname.endsWith('.judicial.gov.tw'));}catch{return false;}
}
export function validateJudicialSummarySnapshot(raw:unknown):JudicialSummarySnapshot {
  const invalid=()=>{throw Error('Invalid public judicial summary snapshot');};
  if(!obj(raw)||!keys(raw,['people','total_people','total_records'])||!Array.isArray(raw.people)||!count(raw.total_people,500)||!count(raw.total_records,2000)||raw.people.length!==raw.total_people||new TextEncoder().encode(JSON.stringify(raw)).byteLength>8_000_000)return invalid();
  const people=new Set<string>(),claims=new Set<string>();let total=0;
  for(const p of raw.people){
    if(!obj(p)||!keys(p,['person_id','person_name','party','district','record_count','records'])||!uuid(p.person_id)||people.has(p.person_id)||typeof p.person_name!=='string'||!p.person_name.trim()||p.person_name.length>300||!nullableText(p.party,300)||!nullableText(p.district,300)||!count(p.record_count,400)||p.record_count<1||!Array.isArray(p.records)||p.records.length!==p.record_count)return invalid();
    people.add(p.person_id);total+=p.record_count;
    for(const c of p.records){
      if(!obj(c)||!keys(c,['claim_id','person_id','claim_type','claim_value','claim_json','source_url','review_score','confidence_level'])||!uuid(c.claim_id)||claims.has(c.claim_id)||c.person_id!==p.person_id||c.claim_type!=='legal_case'||!nullableText(c.claim_value,120000)||!obj(c.claim_json)||!officialCourtUrl(c.source_url)||typeof c.review_score!=='number'||!Number.isFinite(c.review_score)||c.review_score<70||c.review_score>100||!(c.confidence_level==='A'||c.confidence_level==='B'))return invalid();
      claims.add(c.claim_id);
    }
  }
  if(total!==raw.total_records)return invalid();
  return raw as unknown as JudicialSummarySnapshot;
}
const cities=['臺北市','新北市','基隆市','桃園市','新竹市','新竹縣','苗栗縣','臺中市','彰化縣','南投縣','雲林縣','嘉義市','嘉義縣','臺南市','高雄市','屏東縣','宜蘭縣','花蓮縣','臺東縣','澎湖縣','金門縣','連江縣'];
export function publicPersonCity(p:Pick<JudicialSummaryPerson,'district'>):string|null{
  const s=p.district?.trim().replace(/台/g,'臺');
  if(!s)return null;const first=cities.find(c=>s.startsWith(c));
  return first&&cities.filter(c=>s.includes(c)).length===1?first:null;
}
export type JudicialOutcome = {status:LegalCaseStatus;result:LegalJudgmentResult;scoped:boolean};
export function judicialOutcome(c:JudicialSummaryClaim):JudicialOutcome{
  const context={claimId:c.claim_id,personId:c.person_id,sourceUrl:c.source_url};
  const presentation=legalRecordPresentation(c.claim_value,c.claim_json,context);
  const classification=legalCaseClassification(c.claim_json,presentation);
  // The exact reviewed component marker is separately labelled. It never promotes the whole case.
  return {...classification,scoped:reviewedScopedFinalConvictionV1(c.claim_json,{...context,confidenceLevel:c.confidence_level})};
}
export const outcomeKey=(v:JudicialOutcome)=>v.status+'|'+v.result+'|'+String(v.scoped);
export const recordSearch=(p:JudicialSummaryPerson,c:JudicialSummaryClaim,query:string)=>{
  const q=query.trim().toLowerCase();
  return !q||p.person_name.toLowerCase().includes(q)||(typeof c.claim_json.caseNumber==='string'&&Array.from(c.claim_json.caseNumber).slice(0,120).join('').toLowerCase().includes(q));
};
export function recordDate(c:JudicialSummaryClaim):string|null{
  const v=c.claim_json.judgmentDate;if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000'))return null;
  const date=new Date(v+'T00:00:00Z');return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===v?v:null;
}
export function sameJudicialJson(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameJudicialJson(v,b[i]));
  if(!obj(a)||!obj(b))return false;
  return Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>own(b,k)&&sameJudicialJson(a[k],b[k]));
}
export function sameJudicialRecords(a:JudicialSummaryClaim[],b:JudicialSummaryClaim[]):boolean{
  if(a.length!==b.length)return false;const other=new Map(b.map(c=>[c.claim_id,c]));return other.size===b.length&&a.every(c=>sameJudicialJson(c,other.get(c.claim_id)));
}
