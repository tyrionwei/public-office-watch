import index from '../data/archive-legislative-actions-session5-index.json';
import type { Speech,Bill } from './legislativeActionEvidenceValidation';
type Source=Speech['source'];
type Counts={speeches:number;priorOral:number;proposer:number;cosignatory:number};
type Binding=Record<string,string>;
type RoleOriginal={roleSourcePage:number;printedDateTenureValid:boolean};
type OriginalRoleEvidence={sourceSha256:string;receiptSha256:string;officialDetail:string;roleHeaders:{role:string;page:number}[];scope:string};
export type Session5Bill=Bill & {documentSession:number;documentSessionMismatch:boolean;originalRoleEvidence:OriginalRoleEvidence|null;roleOriginal:RoleOriginal|null;partialRoleCoverage:boolean};
export type Session5ActionPayload={term:11;session:5;personId:string;speeches:Speech[];bills:Session5Bill[]};
type Proof={term:11;session:5;personId:string;personHash:string;speechBindings:Binding;billBindings:Binding;roleBindings:Binding;priorBindings:Binding;partialBill:{billNo:string;verifiedRoles:number;withheldIndividualRoleCount:number}};
const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical((v as Record<string,unknown>)[k])])):v;
const digest=async(v:unknown,sort=false)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(sort?canonical(v):v))))).map(n=>n.toString(16).padStart(2,'0')).join('');
const sha=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const integer=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const sessionDate=(v:unknown)=>date(v)&&v>='2026-02-01'&&v<='2026-08-31';
const time=(v:unknown)=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(v);
const safe=(s:unknown,host:string,p?:string)=>{try{if(typeof s!=='string')return false;const u=new URL(s);return u.protocol==='https:'&&u.hostname===host&&!u.username&&!u.password&&!u.port&&(!p||u.pathname===p)}catch{return false}};
const source=(v:Source,id:number)=>{if(!v||!sha(v.sha256)||!sha(v.rowSha256)||!integer(v.row,1,100000)||!safe(v.url,'data.ly.gov.tw','/odw/ID'+id+'Action.action'))return false;const q=new URL(v.url).searchParams;return q.get('term')==='11'&&q.get('sessionPeriod')===(id===421?'5':'05')};
const kinds=new Set(['committee_speech_clip','joint_committee_speech_clip','plenary_speech_clip','official_committee_speech_clip_unclassified','committee_public_hearing_speech_clip','procedural_committee_speech_clip']);
const bindings=(v:unknown):v is Binding=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.values(v).every(sha);
export async function validActionEvidenceSession5(v:unknown,proof:unknown,personId:string,signal?:AbortSignal):Promise<boolean>{
  try{
    if(!globalThis.crypto?.subtle||signal?.aborted||!v||typeof v!=='object'||!proof||typeof proof!=='object'||!Object.prototype.hasOwnProperty.call(index.approvedProofHashes,personId))return false;
    const p=v as Session5ActionPayload,m=proof as Proof;
    // The proof file itself is authenticated by a compiled per-person hash. No fetched digest is trusted on its own.
    if(m.term!==11||m.session!==5||m.personId!==personId||!sha(m.personHash)||!bindings(m.speechBindings)||!bindings(m.billBindings)||!bindings(m.roleBindings)||!bindings(m.priorBindings)||m.partialBill?.billNo!=='202110224940000'||m.partialBill.verifiedRoles!==26||m.partialBill.withheldIndividualRoleCount!==1||await digest(m)!==(index.approvedProofHashes as Binding)[personId]||signal?.aborted)return false;
    const c=(index.countsByPerson as Record<string,Counts>)[personId];
    if(!c||p.term!==11||p.session!==5||p.personId!==personId||!Array.isArray(p.speeches)||!Array.isArray(p.bills)||p.speeches.length!==c.speeches||p.speeches.filter(s=>s.priorOralLink).length!==c.priorOral||p.bills.filter(b=>b.role==='proposer').length!==c.proposer||p.bills.filter(b=>b.role==='cosignatory').length!==c.cosignatory||p.bills.length!==c.proposer+c.cosignatory||await digest(p)!==m.personHash||signal?.aborted)return false;
    const clips=new Set<string>(),bills=new Set<string>();
    for(const s of p.speeches){
      if(signal?.aborted||s.term!==11||s.session!==5||s.classification!=='official_public_clip_only_not_inferred_questioning_or_transcript'||!kinds.has(s.kind)||!sessionDate(s.date)||!time(s.timeStart)||!time(s.timeEnd)||s.timeStart>=s.timeEnd||!/^\d+$/.test(s.clipId)||s.eventId!=='speech:'+s.clipId||clips.has(s.clipId)||!source(s.source,421)||!['https://ivod.ly.gov.tw/Play/Clip/1M/','https://ivod.ly.gov.tw/Play/Clip/300K/'].some(z=>s.video===z+s.clipId)||s.officialSpeechRecord!=='https://ivod.ly.gov.tw/Demand/Speech/'+s.clipId||s.publicClipOnly!==true||s.rosterScope!==null||typeof s.agendaContext!=='string')return false;
      if(s.kind==='plenary_speech_clip'?!integer(s.meeting,1,23):s.meeting!==null)return false;
      if(s.priorOralLink){const o=s.priorOralLink;if(s.kind!=='plenary_speech_clip'||o.meeting!==s.meeting||!(safe(o.source,'ppg.ly.gov.tw')||safe(o.source,'lis.ly.gov.tw'))||await digest({personId,prior:o,clipId:s.clipId,date:s.date},true)!==m.priorBindings[s.eventId])return false;}else if(m.priorBindings[s.eventId])return false;
      clips.add(s.clipId);
      if(await digest({personId,source:s.source,clipId:s.clipId,date:s.date,timeStart:s.timeStart,timeEnd:s.timeEnd,video:s.video,officialSpeechRecord:s.officialSpeechRecord},true)!==m.speechBindings[s.eventId])return false;
    }
    for(const b of p.bills){
      if(signal?.aborted||!/^\d{15}$/.test(b.billNo)||bills.has(b.billNo)||!['proposer','cosignatory'].includes(b.role)||b.proposalFilingDate!==null||b.eventDate!==null||!integer(b.indexedMeeting,1,23)||!integer(b.documentSession,1,6)||!integer(b.documentMeeting,1,30)||b.documentSessionMismatch!==(b.documentSession!==5)||b.documentMeetingMismatch!==(b.documentMeeting!==b.indexedMeeting)||!Array.isArray(b.indexedMeetingDates)||!b.indexedMeetingDates.length||!b.indexedMeetingDates.every(sessionDate)||!source(b.source,20)||Number(new URL(b.source.url).searchParams.get('sessionTimes'))!==b.indexedMeeting||b.statusRetrievalDate!=='2026-12-24'||b.indexedMeetingStatus!=='archived_indexed_meeting_context_not_filing_or_vote'||b.version!==null||b.reportEvidence!==null||b.partialRoleCoverage!==(b.billNo===m.partialBill.billNo))return false;
      const ss=String(b.documentSession).padStart(2,'0'),mm=String(b.documentMeeting).padStart(2,'0'),prefix='https://ppg.ly.gov.tw/ppg/download/agenda1/02/pdf/11/'+ss+'/'+mm+'/LCEWA01_11'+ss+mm+'_';
      if(!b.originalPdf.startsWith(prefix)||!/^\d{5}\.pdf$/.test(b.originalPdf.slice(prefix.length))||b.originalDoc!==b.originalPdf.replace('/pdf/','/word/').replace(/\.pdf$/,'.doc'))return false;
      if(b.originalRoleEvidence){const e=b.originalRoleEvidence;if(!sha(e.sourceSha256)||!sha(e.receiptSha256)||e.officialDetail!=='https://ppg.ly.gov.tw/ppg/bills/'+b.billNo+'/details'||!date(b.originalPrintedDate)||!b.roleOriginal||!integer(b.roleOriginal.roleSourcePage,1,1000)||typeof b.roleOriginal.printedDateTenureValid!=='boolean')return false;}else if(b.originalPrintedDate!==null||b.roleOriginal!==null)return false;
      const {role,sourceName,officialName,roleOriginal,...common}=b;
      if(await digest(common,true)!==m.billBindings[b.billNo]||await digest({personId,billNo:b.billNo,role,sourceName,officialName,roleOriginal},true)!==m.roleBindings[b.billNo+'|'+personId+'|'+role])return false;bills.add(b.billNo);
    }
    return !signal?.aborted;
  }catch{return false;}
}
