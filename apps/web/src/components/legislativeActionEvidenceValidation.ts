import index from '../data/archive-legislative-actions-session6-index.json';
import { approvedActionPersonHashes } from '../data/archive-legislative-actions-session6-person-hashes';
import { approvedSpeechSources, approvedBillSources } from '../data/archive-legislative-actions-session6-source-bindings';
type Source = {url:string;sha256:string;row:number;rowSha256:string};
export type Speech = {eventId:string;term:number;session:number;kind:string;meeting:number|null;committee:string|null;date:string;timeStart:string;timeEnd:string;clipId:string;title:string;agendaContext:string;publicClipOnly:boolean;rosterScope:string|null;video:string;officialSpeechRecord:string;rawName:string;sourceArea:string;source:Source;priorOralLink:{source:string;title:string;meeting:number}|null;classification:string};
export type Bill = {billNo:string;title:string;sourceOrganization:string;indexedMeeting:number;indexedMeetingDates:string[];indexedMeetingStatus:string;documentMeeting:number;documentMeetingMismatch:boolean;proposalFilingDate:null;eventDate:null;originalPrintedDate:string|null;statusAtRetrieval:string;statusRetrievalDate:string;originalPdf:string;originalDoc:string;source:Source;reviewStatus:string;version:{status:string;originalSha256:string;sourceEvidenceSha256:string;detailPage:string;originalDeclaredTotal:number;apiDeclaredTotal:number}|null;reportEvidence:{agendaNo:string;meetingNo:string;relDocNum:string;opinion:string;source:string;sourceSha256:string;rowSha256:string;resolution?:{text:string;source:string;sourceSha256:string;rowSha256:string;scope:string}}|null;role:'proposer'|'cosignatory';sourceName:string;officialName:string};
export type ActionPayload={term:11;session:6;personId:string;speeches:Speech[];bills:Bill[]};
const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical((v as Record<string,unknown>)[k])])):v;
const digest=async (v:unknown,sort=false)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sort?canonical(v):v))))).map(n=>n.toString(16).padStart(2,'0')).join('');
const sha=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const integer=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
const date=(v:unknown):v is string=>typeof v==='string'&&/^2026-\d\d-\d\d$/.test(v)&&v>='2026-09-01'&&v<='2026-12-23'&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const time=(v:unknown):v is string=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
const safe=(v:unknown,host:string,path?:string)=>{try{if(typeof v!=='string')return false;const u=new URL(v);return u.protocol==='https:'&&u.hostname===host&&!u.port&&!u.username&&!u.password&&(!path||u.pathname===path);}catch{return false;}};
const source=(s:Source,id:number)=>!!s&&sha(s.sha256)&&sha(s.rowSha256)&&integer(s.row,0,100000)&&safe(s.url,'data.ly.gov.tw','/odw/ID'+id+'Action.action')&&new URL(s.url).searchParams.get('term')==='11'&&new URL(s.url).searchParams.get('sessionPeriod')===(id===421?'6':'06');
const officialBillDocuments=(b:Bill)=>{const n=String(b.documentMeeting).padStart(2,'0'),prefix='https://ppg.ly.gov.tw/ppg/download/agenda1/02/',pdf=prefix+'pdf/11/06/'+n+'/LCEWA01_1106'+n+'_';if(!b.originalPdf.startsWith(pdf)||!/^\d{5}\.pdf$/.test(b.originalPdf.slice(pdf.length)))return false;return b.originalDoc===b.originalPdf.replace('/pdf/','/word/').replace(/\.pdf$/,'.doc');};
const kinds=new Set(['committee_speech_clip','joint_committee_speech_clip','plenary_speech_clip','official_committee_speech_clip_unclassified','committee_public_hearing_speech_clip','procedural_committee_speech_clip']);
export async function validActionEvidence(v:unknown,personId:string,signal?:AbortSignal):Promise<boolean> {
  try {
    if(!globalThis.crypto?.subtle || !v || typeof v!=='object' || signal?.aborted || !Object.prototype.hasOwnProperty.call(approvedActionPersonHashes,personId))return false;
    const p=v as ActionPayload;
    if(p.term!==11||p.session!==6||p.personId!==personId||!Array.isArray(p.speeches)||!Array.isArray(p.bills))return false;
    const counts=(index.countsByPerson as Record<string,{speeches:number;priorOral:number;proposer:number;cosignatory:number}>)[personId];
    if(!counts||p.speeches.length!==counts.speeches||p.speeches.filter(s=>s.priorOralLink).length!==counts.priorOral||p.bills.filter(b=>b.role==='proposer').length!==counts.proposer||p.bills.filter(b=>b.role==='cosignatory').length!==counts.cosignatory||p.bills.length!==counts.proposer+counts.cosignatory)return false;
    // Hash the reserialized parsed JSON in insertion order, matching the stage generator; this is not a raw HTTP byte hash.
    if(await digest(p)!==approvedActionPersonHashes[personId]||signal?.aborted)return false;
    const clips=new Set<string>(),bills=new Set<string>();
    for(const s of p.speeches){
      if(signal?.aborted)return false;
      if(s.term!==11||s.session!==6||s.classification!=='official_public_clip_only_not_inferred_questioning_or_transcript'||!kinds.has(s.kind)||!date(s.date)||s.date>'2026-12-22'||!time(s.timeStart)||!time(s.timeEnd)||s.timeEnd<=s.timeStart||!/^\d+$/.test(s.clipId)||s.eventId!=='speech:'+s.clipId||clips.has(s.clipId)||!source(s.source,421)||s.video!=='https://ivod.ly.gov.tw/Play/Clip/1M/'+s.clipId||s.officialSpeechRecord!=='https://ivod.ly.gov.tw/Demand/Speech/'+s.clipId||typeof s.publicClipOnly!=='boolean'||typeof s.agendaContext!=='string')return false;
      if(s.priorOralLink){const n=String(s.priorOralLink.meeting).padStart(2,'0'),prefix='https://ppg.ly.gov.tw/ppg/SittingYuanInfo/download/agendarec1/02/pdf/11/06/'+n+'LCEWC03_1106'+n+'.pdf#page=';if(s.kind!=='plenary_speech_clip'||!integer(s.priorOralLink.meeting,1,11)||!safe(s.priorOralLink.source,'ppg.ly.gov.tw')||!s.priorOralLink.source.startsWith(prefix)||!/^[1-9][0-9]*$/.test(s.priorOralLink.source.slice(prefix.length)))return false;}
      clips.add(s.clipId);
      if(await digest({personId,source:s.source,clipId:s.clipId,date:s.date,timeStart:s.timeStart,timeEnd:s.timeEnd,video:s.video,officialSpeechRecord:s.officialSpeechRecord},true)!==approvedSpeechSources[s.eventId])return false;
    }
    for(const b of p.bills){
      if(signal?.aborted)return false;
      if(!/^\d{15}$/.test(b.billNo)||bills.has(b.billNo)||!['proposer','cosignatory'].includes(b.role)||b.proposalFilingDate!==null||b.eventDate!==null||!integer(b.indexedMeeting,1,11)||!integer(b.documentMeeting,1,11)||b.documentMeetingMismatch!==(b.indexedMeeting!==b.documentMeeting)||!Array.isArray(b.indexedMeetingDates)||!b.indexedMeetingDates.every(date)||!source(b.source,20)||Number(new URL(b.source.url).searchParams.get('sessionTimes'))!==b.indexedMeeting||!officialBillDocuments(b)||b.originalPrintedDate!==null&&!date(b.originalPrintedDate)||b.statusRetrievalDate!=='2026-12-23'||(b.indexedMeeting===11)!==(b.indexedMeetingStatus==='in_progress_future_2026-12-29_not_inferred'))return false;
      if(b.version&&(!sha(b.version.originalSha256)||!sha(b.version.sourceEvidenceSha256)||b.version.detailPage!=='https://ppg.ly.gov.tw/ppg/bills/'+b.billNo+'/details'))return false;
      if(b.reportEvidence&&(!safe(b.reportEvidence.source,'data.ly.gov.tw','/odw/ID3Action.action')||!sha(b.reportEvidence.sourceSha256)||!sha(b.reportEvidence.rowSha256)||b.reportEvidence.resolution&&(!safe(b.reportEvidence.resolution.source,'data.ly.gov.tw','/odw/ID23Action.action')||!sha(b.reportEvidence.resolution.sourceSha256)||!sha(b.reportEvidence.resolution.rowSha256))))return false;
      bills.add(b.billNo);
      if(await digest({source:b.source,originalPdf:b.originalPdf,originalDoc:b.originalDoc,indexedMeeting:b.indexedMeeting,documentMeeting:b.documentMeeting,version:b.version,reportEvidence:b.reportEvidence},true)!==approvedBillSources[b.billNo])return false;
    }
    return !signal?.aborted;
  }catch{return false;}
}