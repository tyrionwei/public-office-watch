import data from '../data/reviewed-wu-s5-written-evidence.json' with {type:'json'};
import index from '../data/archive-legislative-actions-session5-index.json' with {type:'json'};
import approvedClaim from '../data/reviewed-wu-pledge-evidence.json' with {type:'json'};

type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj|null=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:null;
const sha=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const ranges=(v:unknown)=>Array.isArray(v)&&v.every(r=>{const o=obj(r);return o&&Number.isInteger(o.from)&&Number.isInteger(o.to)&&Number(o.from)>=1&&Number(o.to)>=Number(o.from)});
export type WrittenEvidenceEntry=(typeof data.entries)[number];
export { data as writtenEvidenceData };
const allowed=new Set(['168145:8','168252:7','168729:8','169257:16','169258:14','169258:15','169258:16','169258:30','169658:8','169717:8','169717:25','169717:26','169917:26','169948:26','169961:28','170075:27','170173:18','170510:15','170510:16','170558:8','170954:8','170954:30','169364:8','169364:14','169364:16','168312:26','168312:8']);
const expectedEditorialHash='50e9d46203efbc2c221ce589116c96ac2e5f2295d2b2ddbbb1e00c706e3311ef';
const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical((v as Record<string,unknown>)[k])])):v;
export async function writtenEditorialDigestMatches(candidate:unknown=data):Promise<boolean>{try{if(!globalThis.crypto?.subtle)return false;const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(candidate)))))).map(n=>n.toString(16).padStart(2,'0')).join('');return hash===expectedEditorialHash;}catch{return false}}
export const approvedWrittenProofHash=()=>Object.prototype.hasOwnProperty.call(index.approvedProofHashes,data.personId)&&(index.approvedProofHashes as Record<string,string>)[data.personId]===data.expectedProofHash;
export function writtenLoadedShareBindingsMatch(claimId:string,items:readonly {itemKey:string;displayOrder:number;promiseText:string}[]):boolean{if(!writtenEvidenceAvailable())return false;return claimId===data.claimId&&data.claimId===approvedClaim.claimId&&items.length===approvedClaim.rawItems.length&&items.length===data.expectedItemKeys.length&&new Set(items.map(it=>it.itemKey)).size===items.length&&items.every((it,i)=>it.displayOrder===i+1&&it.promiseText===approvedClaim.rawItems[i]&&it.itemKey===data.expectedItemKeys[i]);}
const gazette='https://ppg.ly.gov.tw/ppg/PublicationOfficialGazettes/download/communique1/final/pdf/115/29/LCIDC01_1152902.pdf';
const oral='https://ppg.ly.gov.tw/ppg/PublicationBulletinDetail/download/communique1/final/pdf/115/35/LCIDC01_1153501_00005.pdf#page=1';
export function writtenEvidenceSchemaValid(candidate:unknown=data):boolean{
  try{
    const q=obj(candidate);if(!q||q.personId!=='9a63a142-bc4b-4140-9ac7-a60c6b31075f'||q.term!==11||q.session!==5||!sha(q.expectedPersonHash)||!sha(q.expectedProofHash)||!sha(q.reviewSha256)||!sha(q.packetSha256)||!sha(q.localProofSha256)||q.claimId!==data.claimId||!Array.isArray(q.expectedItemKeys)||q.expectedItemKeys.length!==30||!q.expectedItemKeys.every(sha)||new Set(q.expectedItemKeys).size!==30||!Array.isArray(q.entries)||q.entries.length!==27)return false;
    const counts=obj(q.counts);if(!counts||counts.rawSources!==31||counts.candidateLinks!==29||counts.writtenOnly!==22||counts.overlapOnly!==3||counts.gazetteOnly!==2||counts.heldOpening!==2||counts.heldDuplicateClips!==2||counts.downgraded!==2||counts.uniqueActions!==null)return false;
    const seen=new Set<string>();
    const direct=new Set(['169258:16','169258:30','169717:26','169961:28','170510:15','170510:16','168312:26']);
    for(const row of q.entries){const e=obj(row),s=obj(e?.sourceIndex);if(!e||!s||!Number.isInteger(e.ordinal)||typeof e.clipId!=='string'||!allowed.has(e.clipId+':'+e.ordinal)||seen.has(e.clipId+':'+e.ordinal)||e.eventId!=='speech:'+e.clipId||!sha(e.sourceSha256)||!sha(e.localSourceBinding)||!sha(s.sha256)||!sha(s.rowSha256)||!Number.isInteger(s.row)||Number(s.row)<1||typeof s.url!=='string'||!s.url.startsWith('https://data.ly.gov.tw/odw/ID421Action.action?')||!['direct','partial'].includes(String(e.relation))||typeof e.date!=='string'||!/^2026-0[3-8]-\d{2}$/.test(e.date)||e.clipAlignment!=='unverified'||e.notFulfillment!==true||e.noUniqueActionCount!==true||typeof e.summaryZh!=='string'||!e.summaryZh||typeof e.summaryEn!=='string'||!e.summaryEn||!ranges(e.lineRanges)||!ranges(e.responseLineRanges))return false;
      seen.add(e.clipId+':'+e.ordinal);if(e.relation!==(direct.has(e.clipId+':'+e.ordinal)?'direct':'partial'))return false;
      if(e.clipId==='168312'){
        const page=e.ordinal===26?121:124;
        if(e.id!=='s5-gazette:168312:'+e.ordinal||e.sourceKind!=='official_gazette_only'||e.sourceUrl!==gazette+'#page='+page||e.sourceSha256!=='8b40bc3375548e205c5d053da3651778d1aac2e35e286d63c098fce96cdbb428'||e.page!==page||e.printedPage!==page-2||e.clockPrecision!=='conflict'||e.priorOralLink!==null||e.relation!==(page===121?'direct':'partial')||(e.lineRanges as unknown[]).length!==0||(e.responseLineRanges as unknown[]).length!==0)return false;
      }else{
        if(e.id!=='s5-written:'+e.clipId+':'+e.ordinal||e.sourceKind!=='official_written_transcript'||e.sourceUrl!=='https://ivod.ly.gov.tw/Demand/Speech/'+e.clipId||!(e.lineRanges as unknown[]).length||e.page!==null||e.printedPage!==null)return false;
        const expectedPrecision=e.clipId==='169658'||e.clipId==='169917'?'missing':e.clipId==='169948'?'hour':'minute';
        if(e.clockPrecision!==expectedPrecision)return false;
        if(e.clipId==='169364'){const o=obj(e.priorOralLink);if(!o||o.source!==oral||o.title!=='院會口頭質詢'||o.meeting!==9||e.relation!=='partial')return false;}else if(e.priorOralLink!==null)return false;
      }
      if(e.responseZh===null?(e.responseEn!==null||(e.responseLineRanges as unknown[]).length!==0):typeof e.responseZh!=='string'||!e.responseZh.trim()||typeof e.responseEn!=='string'||!e.responseEn.trim()||(e.sourceKind==='official_written_transcript'&&(e.responseLineRanges as unknown[]).length===0))return false;
    }return seen.size===allowed.size;
  }catch{return false}
}
const schemaOK=writtenEvidenceSchemaValid();
export const writtenEvidenceAvailable=()=>schemaOK&&approvedWrittenProofHash();
export const writtenPledgeEvidenceLinks=(ordinal:number)=>writtenEvidenceAvailable()?data.entries.filter(e=>e.ordinal===ordinal):[];
export function writtenPledgeBindingsMatch(payload:unknown,proof:unknown):boolean{
  if(!writtenEvidenceAvailable())return false;
  const p=obj(payload),q=obj(proof),b=obj(q?.speechBindings);
  if(p?.personId!==data.personId||p.term!==11||p.session!==5||!Array.isArray(p.speeches)||q?.personId!==data.personId||q.term!==11||q.session!==5||q.personHash!==data.expectedPersonHash||!b)return false;
  return data.entries.every(e=>{
    const hits=(p.speeches as unknown[]).map(obj).filter(s=>s?.eventId===e.eventId);if(hits.length!==1)return false;
    const s=hits[0],src=obj(s?.source),prior=obj(s?.priorOralLink);
    return s?.rawName==='吳沛憶'&&s.clipId===e.clipId&&s.date===e.date&&s.officialSpeechRecord==='https://ivod.ly.gov.tw/Demand/Speech/'+e.clipId&&src?.url===e.sourceIndex.url&&src.sha256===e.sourceIndex.sha256&&src.rowSha256===e.sourceIndex.rowSha256&&src.row===e.sourceIndex.row&&b[e.eventId]===e.localSourceBinding&&(e.priorOralLink?prior?.source===e.priorOralLink.source&&prior.title===e.priorOralLink.title&&prior.meeting===e.priorOralLink.meeting:s.priorOralLink===null);
  });
}