import type { HistoricalIndex, HistoricalLegacy, HistoricalPayload, HistoricalSpeech } from './legislativeActionEvidenceValidationHistorical';

type Outcome = 'semantic_reviewed' | 'multi_reviewed_no_single_merge' | 'timing_hold';
type ReviewPage = {page:number;textSha256:string};
type ReviewGroup = {group:string;source:string;pdfSha256:string;pages:ReviewPage[]};
type ReviewClip = {clipId:string;source:string;transcriptSha256:string;indexRowSha256:string;groups:string[]};
export type Session2ReviewRow = {date:string;meeting:number;source:string;video:string;copies:number;outcome:Outcome;groups:ReviewGroup[];clips:ReviewClip[];reviewReportSha256s:string[]};
export type Session2ReviewedClip = {outcome:'semantic_reviewed'|'multi_reviewed_no_single_merge';clip:ReviewClip};
export type Session2OralReviewResult={rows:Map<string,Session2ReviewRow>;clips:Map<string,Session2ReviewedClip>};

const pinnedManifest='737f7ea0d5c1e45460f68fc79d328dafd3514653e0ff9afdf556f3ee7f6b7033';
const pinnedSourceInput='FDCBC790EF1E2B40DCFCB00E73BA868D3AB225C4244D2425DE7B2797A5CA336D';
const expectedCoverage={reviewedGroups:200,singletonGroups:192,multiGroups:3,timingHolds:5,linkedClips:198,legacyRawRows:203};
const exactKeys=(o:object,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));
const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const sha=(v:unknown):v is string=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const int=(v:unknown,a:number,b:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=a&&v<=b;
const text=(v:unknown):v is string=>typeof v==='string'&&v.length>0;
const minutes=(v:unknown):v is string=>{try{if(typeof v!=='string')return false;const u=new URL(v);return u.protocol==='https:'&&u.hostname==='ppg.ly.gov.tw'&&!u.username&&!u.password&&!u.port&&/^\/ppg\/SittingYuanInfo\/download\/agendarec1\/02\/pdf\/11\/02\/[A-Za-z0-9_]+\.pdf$/.test(u.pathname)&&/^#page=[1-9][0-9]*$/.test(u.hash)&&u.search==='';}catch{return false;}};
const outcomes:Record<string,HistoricalLegacy['state']>={semantic_reviewed:'semantic_candidate',multi_reviewed_no_single_merge:'multi_group_semantic_candidate',timing_hold:'held'};
export const session2LegacyKey=(r:Pick<HistoricalLegacy,'date'|'meeting'>)=>r.date+'|'+r.meeting;

// Existing payload must have passed decodeHistoricalActionEvidence before this overlay is accepted.
// It does not mutate the payload, roles, source clock, stable-ID links, or additive coverage count.
export function validateSession2OralReview(payload:HistoricalPayload,index:HistoricalIndex,raw:unknown):Session2OralReviewResult|null{
 try{
  if(payload.term!==11||payload.session!==2||index.term!==11||index.session!==2||index.sourceInputSha256!==pinnedSourceInput||index.coverage.exactAdditionalCoverageAvailable!==false||payload.additionalClipCoverage!==null||index.coverage.additionalCoverage!==null||index.counts.speeches!==4049||index.counts.exactOral!==0||index.counts.semanticCandidates!==198||index.counts.legacyReview!==200||index.counts.proposer!==2789||index.counts.cosignatory!==17052)return null;
  if(!obj(raw)||!exactKeys(raw,['term','session','version','legacySourceInputSha256','reviewManifestSha256','coverage','people'])||raw.term!==11||raw.session!==2||raw.version!==1||raw.legacySourceInputSha256!==pinnedSourceInput||raw.reviewManifestSha256!==pinnedManifest||!obj(raw.coverage)||!obj(raw.people))return null;
  const declared=raw.coverage,allPeople=raw.people;
  if(!exactKeys(declared,Object.keys(expectedCoverage))||Object.entries(expectedCoverage).some(([k,v])=>declared[k]!==v)||index.people.length!==111||new Set(index.people).size!==111||!exactKeys(allPeople,index.people))return null;
  const counts={reviewedGroups:0,singletonGroups:0,multiGroups:0,timingHolds:0,linkedClips:0,legacyRawRows:0},globalClips=new Set<string>();
  for(const personId of index.people){
   const item=allPeople[personId],personCounts=index.countsByPerson[personId];
   if(!obj(item)||!exactKeys(item,['payloadSha256','rows'])||!sha(item.payloadSha256)||item.payloadSha256!==index.approvedPayloadHashes[personId]||!personCounts||!Array.isArray(item.rows)||item.rows.length!==personCounts.legacyReview)return null;
   let personClips=0;const rowKeys=new Set<string>();
   for(const r of item.rows){
    if(!obj(r)||!exactKeys(r,['date','meeting','source','video','copies','outcome','groups','clips','reviewReportSha256s'])||!text(r.date)||!int(r.meeting,1,18)||!minutes(r.source)||!text(r.video)||!int(r.copies,1,100)||!Array.isArray(r.groups)||!Array.isArray(r.clips)||!Array.isArray(r.reviewReportSha256s)||r.reviewReportSha256s.length<1||r.reviewReportSha256s.length>3||!r.reviewReportSha256s.every(sha)||new Set(r.reviewReportSha256s).size!==r.reviewReportSha256s.length)return null;
    const key=r.date+'|'+r.meeting;
    if(rowKeys.has(key))return null;rowKeys.add(key);
    if(r.outcome==='semantic_reviewed'){if(r.groups.length!==1||r.clips.length!==1)return null;counts.singletonGroups++;}
    else if(r.outcome==='multi_reviewed_no_single_merge'){if(r.groups.length!==2||r.clips.length!==2)return null;counts.multiGroups++;}
    else if(r.outcome==='timing_hold'){if(r.groups.length!==1||r.clips.length!==0)return null;counts.timingHolds++;}
    else return null;
    const groupNames=new Set<string>(),clipGroups=new Set<string>();
    for(const g of r.groups){
     if(!obj(g)||!exactKeys(g,['group','source','pdfSha256','pages'])||!text(g.group)||groupNames.has(g.group)||!minutes(g.source)||!sha(g.pdfSha256)||!Array.isArray(g.pages)||g.pages.length<1||g.pages.length>4)return null;
     groupNames.add(g.group);const pages=new Set<number>();for(const pg of g.pages){if(!obj(pg)||!exactKeys(pg,['page','textSha256'])||!int(pg.page,1,10000)||pages.has(pg.page)||!sha(pg.textSha256))return null;pages.add(pg.page);}
    }
    for(const c of r.clips){
     if(!obj(c)||!exactKeys(c,['clipId','source','transcriptSha256','indexRowSha256','groups'])||!text(c.clipId)||!/^\d+$/.test(c.clipId)||globalClips.has(c.clipId)||c.source!=='https://ivod.ly.gov.tw/Demand/Speech/'+c.clipId||!sha(c.transcriptSha256)||!sha(c.indexRowSha256)||!Array.isArray(c.groups)||c.groups.length!==1||!text(c.groups[0])||!groupNames.has(c.groups[0])||clipGroups.has(c.groups[0]))return null;
     globalClips.add(c.clipId);clipGroups.add(c.groups[0]);personClips++;
    }
    counts.reviewedGroups++;counts.linkedClips+=r.clips.length;counts.legacyRawRows+=r.copies;
   }
   if(personClips!==personCounts.semanticCandidates)return null;
  }
  if(Object.entries(expectedCoverage).some(([k,v])=>counts[k as keyof typeof counts]!==v)||globalClips.size!==198)return null;
  const entry=allPeople[payload.personId];
  if(!obj(entry)||!Array.isArray(entry.rows)||entry.rows.length!==payload.legacyOralReview.length)return null;
  const reviewRows=entry.rows as Session2ReviewRow[],actualSpeeches=new Map<string,HistoricalSpeech>(payload.speeches.map(s=>[s.clipId,s])),rows=new Map<string,Session2ReviewRow>(),clips=new Map<string,Session2ReviewedClip>();
  if(actualSpeeches.size!==payload.speeches.length)return null;
  for(const r of reviewRows){
   const key=session2LegacyKey(r),actual=payload.legacyOralReview.filter(l=>session2LegacyKey(l)===key);
   if(actual.length!==1||rows.has(key))return null;
   const l=actual[0];
   if(l.source!==r.source||l.video!==r.video||l.copies!==r.copies||l.state!==outcomes[r.outcome]||l.groups.length!==r.groups.length||l.groups.some((g,i)=>g.group!==r.groups[i].group||g.source!==r.groups[i].source)||l.candidateClipIds.length!==r.clips.length||l.candidateClipIds.some((id,i)=>id!==r.clips[i].clipId))return null;
   rows.set(key,r);
   for(const c of r.clips){
    const s=actualSpeeches.get(c.clipId),sem=s?.legacySemanticCandidate;
    if(r.outcome==='timing_hold'||!s||s.kind!=='plenary_speech_clip'||s.date!==r.date||s.meeting!==r.meeting||s.eventId!=='speech:'+c.clipId||s.priorOralLink||!sem||sem.state!==l.state||sem.date!==r.date||sem.meeting!==r.meeting||sem.source!==r.source||s.officialSpeechRecord!==c.source||s.source.rowSha256!==c.indexRowSha256||clips.has(c.clipId))return null;
    clips.set(c.clipId,{outcome:r.outcome,clip:c});
   }
  }
  if(rows.size!==payload.legacyOralReview.length||clips.size!==payload.speeches.filter(s=>s.legacySemanticCandidate).length)return null;
  return {rows,clips};
 }catch{return null;}
}
