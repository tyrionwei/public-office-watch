type Obj=Record<string,unknown>;
type Context={claimId?:unknown;personId?:unknown;sourceUrl?:unknown;confidenceLevel?:unknown};
const object=(v:unknown):Obj|null=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v as Obj:null;
const bounded=(v:unknown,max=1000):v is string=>typeof v==='string'&&/[^\t\n\v\f\r \u3000]/u.test(v)&&Array.from(v).length<=max;
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v);
const courtPrefix='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=';
function courtDate(v:unknown):string|null{
 if(typeof v!=='string'||v.length>1000||!v.startsWith(courtPrefix))return null;
 const a=v.slice(courtPrefix.length).split('%2C');
 if(a.length!==6||!(/^[A-Z]{3,5}$/.test(a[0]))||!(/^[0-9]{1,4}$/.test(a[1]))||!(/^(?:[A-Za-z0-9_-]|%[0-9A-F]{2})+$/.test(a[2]))||!(/^[0-9]+$/.test(a[3]))||!(/^[0-9]{8}$/.test(a[4]))||!(/^[0-9]+$/.test(a[5])))return null;
 return a[4];
}
const evidenceUrl=(v:unknown):v is string=>typeof v==='string'&&v.length<=1000&&/^https:\/\/(?:[a-z0-9-]+\.)*judicial\.gov\.tw\/[^\s\u3000]+$/.test(v);
const dateOk=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&v>='1900-01-01'&&v<='2100-12-31'&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const instanceOk=(v:unknown)=>v===1||v===2||v===3;
const exact=(a:unknown,b:unknown):boolean=>{
 if(a===b)return true;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((value,i)=>exact(value,b[i]));
 const x=object(a),y=object(b);if(!x||!y)return false;
 const keys=Object.keys(x);return keys.length===Object.keys(y).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(y,k)&&exact(x[k],y[k]));
};
const has=(o:Obj,k:string)=>Object.prototype.hasOwnProperty.call(o,k);
export function reviewedScopedFinalConvictionV1(json:Obj,ctx:Context):boolean{
 const m=object(json.scopedFinalityReview),f=object(json.finality);
 if(!m||!f||!uuid(ctx.claimId)||!uuid(ctx.personId)||ctx.confidenceLevel!=='A'||!courtDate(ctx.sourceUrl)
 ||m.version!=='scoped-finality-review-v1'||m.verificationStatus!=='reviewed_exact_scopes'
 ||m.claimId!==ctx.claimId||m.personId!==ctx.personId||m.sourceUrl!==ctx.sourceUrl||Object.keys(m).length!==6
 ||json.recordType!=='criminal'||json.caseStage!=='criminal_judgment'||json.legalCasePublicEligible!==true
 ||f.status!=='historical_judgment_verified'||f.isFinal!==null||!bounded(f.scope)||!bounded(f.basis)
 ||!bounded(json.caseNumber)||!dateOk(json.judgmentDate)||!instanceOk(json.judgmentInstance)
 ||['historicalDisposition','judgmentDisposition','historicalJudgmentDisposition','claimId','personId','sourceUrl','confidenceLevel','rawClaimJson'].some(k=>has(json,k)))return false;
 const original={...json};delete original.scopedFinalityReview;
 if(!exact(m.reviewedClaim,original))return false;
 if(!Array.isArray(json.evidenceSources)||json.evidenceSources.length<1||json.evidenceSources.length>32||!Array.isArray(json.scopedOutcomes)||json.scopedOutcomes.length<2||json.scopedOutcomes.length>32)return false;
 const urls=new Set<string>();for(const item of json.evidenceSources){const e=object(item);if(!e||!evidenceUrl(e.url)||urls.has(e.url)||e.tier!=='official'||e.verificationStatus!=='verified_case_source')return false;urls.add(e.url);}
 if(typeof ctx.sourceUrl!=='string'||!urls.has(ctx.sourceUrl)||courtDate(ctx.sourceUrl)!==json.judgmentDate.replace(/-/g,''))return false;
 const seen=new Set<string>(),sourceContexts=new Map<string,string>();let guilty=false,unknown=false,primaryReferenced=false;
 for(const item of json.scopedOutcomes){
  const s=object(item);if(!s||Object.keys(s).length!==6||!bounded(s.scope)||seen.has(s.scope)||!dateOk(s.judgmentDate)||!instanceOk(s.judgmentInstance)||typeof s.sourceUrl!=='string'||!urls.has(s.sourceUrl)||courtDate(s.sourceUrl)!==s.judgmentDate.replace(/-/g,''))return false;
  const identity=s.judgmentDate+'|'+String(s.judgmentInstance);if(sourceContexts.has(s.sourceUrl)&&sourceContexts.get(s.sourceUrl)!==identity)return false;sourceContexts.set(s.sourceUrl,identity);
  if(s.sourceUrl===ctx.sourceUrl){if(s.judgmentDate!==json.judgmentDate||s.judgmentInstance!==json.judgmentInstance)return false;primaryReferenced=true;}
  seen.add(s.scope);
  if(s.result==='guilty_final'||s.result==='acquitted_final'){if(s.isFinal!==true)return false;if(s.result==='guilty_final')guilty=true;}
  else {if(s.isFinal!==null)return false;
   if((s.result==='guilty_appellate'||s.result==='acquitted_appellate')&&s.judgmentInstance===2)unknown=true;
   else if((s.result==='guilty_first_instance'||s.result==='acquitted_first_instance')&&s.judgmentInstance===1)unknown=true;
   else if(s.result!=='not_separate_acquittal')return false;}
 }
 return guilty&&unknown&&primaryReferenced;
}
