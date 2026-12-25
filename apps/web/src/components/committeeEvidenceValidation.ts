import {approvedAlternateSources} from '../data/archive-committee-evidence-alternate-approved-sources.ts';
import {approvedS6Sources} from '../data/archive-committee-evidence-session6-approved-sources.ts';
import {approvedS6PersonHashes} from '../data/archive-committee-evidence-session6-approved-person-hashes.ts';
import {approvedS1Sources} from '../data/archive-committee-evidence-session1-approved-sources.ts';
import {approvedS1PersonHashes} from '../data/archive-committee-evidence-session1-approved-person-hashes.ts';
import {approvedS2Sources} from '../data/archive-committee-evidence-session2-approved-sources.ts';
import {approvedS2PersonHashes} from '../data/archive-committee-evidence-session2-approved-person-hashes.ts';
import {approvedS5Sources} from '../data/archive-committee-evidence-session5-approved-sources.ts';
import {approvedS5PersonHashes} from '../data/archive-committee-evidence-session5-approved-person-hashes.ts';
import {approvedS3PersonHashes} from '../data/archive-committee-evidence-session3-approved-person-hashes.ts';
import {approvedS3Sources} from '../data/archive-committee-evidence-session3-approved-sources.ts';
import {approvedS4Sources} from '../data/archive-committee-evidence-session4-approved-sources.ts';
import {approvedS4PersonHashes} from '../data/archive-committee-evidence-session4-approved-person-hashes.ts';
export type Role='present'|'observer'|'leave';
type PartialRosterCoverage={classificationSources?:{date:string;source:string}[];unverifiedScheduledDates:string[];unreconciledOtherOrdinalDates:string[];classificationSource:string};
type AlternateOriginal={source:string;sourceSha256:string;sourceTextSha256:string;sourcePage:number;printedPage:number;declaredObserverCount:number;parsedObserverCount:number};
type ScopedSourceAlias={key:string;sourceName:string;officialName:string;personId:string;source:string;sourcePrintedPage:number;sourceEvidence:string;membershipSource:string;membershipRow:number;officialWebTextIndependentlyRechecked:boolean;scopeDate:string};
export type Evidence={sourceAlias?:ScopedSourceAlias;currentGazetteCorroboration?:{source:string;sha256:string;rawHeading:string;scope:string};rawSourcePageSha256?:string;dateReconciliation?:{rawHeading:string;verifiedDate:string;officialWeekday:string;attachmentPageDate:string;disposition:string;officialMeetingPage:string;officialQuestioningPage:string;officialGazette:string;gazetteWordOriginal:string;gazetteWordSha256:string;gazetteEvidenceSha256:string;otherDateVerified:boolean};alternateOriginal?:AlternateOriginal;partialRosterCoverage?:PartialRosterCoverage;role:Role;dates:string[];source:string;sourceSha256?:string;reviewExcerptSha256?:string;sourceTextSha256?:string;renderSha256?:string;originalRechecked:boolean;officialWebTextRechecked?:boolean;transcriptSha256?:string;sourceType:string;scope:'shared_meeting_roster'|'single_day';competingVersions:boolean|null;sessionMembershipSnapshot:string;roleNote?:string;sourcePage?:number;printedPage?:number;sourceFormat?:string;sourceParagraphStart?:number;sourceParagraphEnd?:number;meetingPage?:string;roleFieldStatus?:Record<Role,string>};
export type RecordGroup={key:string;committee:string;kind:string;meeting:number;evidence:Evidence[]};
export type PersonEvidence={personId:string;term:number;session:number;records:RecordGroup[]};
export type Session=1|2|3|4|5|6;
const dateRanges={1:{first:'2024-02-20',last:'2024-07-16'},2:{first:'2024-09-20',last:'2025-01-31'},3:{first:'2025-02-01',last:'2025-08-31'},4:{first:'2025-09-19',last:'2026-01-31'},5:{first:'2026-02-01',last:'2026-08-31'},6:{first:'2026-10-08',last:'2026-12-21'}} as const;
export function validUrl(s:unknown){if(typeof s!=='string')return undefined;try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&['ppg.ly.gov.tw','www.ly.gov.tw','lis.ly.gov.tw'].includes(u.hostname)?u.href:undefined}catch{return undefined}}
// URL fragment is a page locator, not document identity. Content hash identifies a verified original version.
export function sourceDocumentIdentity(e:Evidence){const url=new URL(e.source);url.hash='';return {url:url.href,originalHash:e.sourceSha256};}
export function conflictingSourceVersions(a:Evidence,b:Evidence){
 const x=sourceDocumentIdentity(a),y=sourceDocumentIdentity(b);
 if(x.originalHash&&y.originalHash&&x.originalHash===y.originalHash)return true;
 if(x.url!==y.url)return false;
 return !(x.originalHash&&y.originalHash&&x.originalHash!==y.originalHash&&a.competingVersions===true&&b.competingVersions===true);
}
export function validDate(s:unknown,session:Session){if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d$/.test(s)||s<dateRanges[session].first||s>dateRanges[session].last)return false;const dt=new Date(s+'T00:00:00Z');return !Number.isNaN(dt.valueOf())&&dt.toISOString().slice(0,10)===s}
const validHash=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const hashAbsent=(v:unknown)=>v===undefined;
const optionalHash=(v:unknown)=>hashAbsent(v)||validHash(v);
function validS5Source(e:Evidence){
 const noOriginalHash=hashAbsent(e.sourceSha256),noReviewHash=hashAbsent(e.reviewExcerptSha256),noTranscript=hashAbsent(e.transcriptSha256),noTextHash=hashAbsent(e.sourceTextSha256);
 if(!optionalHash(e.sourceSha256)||!optionalHash(e.reviewExcerptSha256)||!optionalHash(e.transcriptSha256)||!optionalHash(e.sourceTextSha256)||!optionalHash(e.renderSha256))return false;
 if(e.sourceType==='official_session_report_original_visual_transcription')return e.originalRechecked===true&&e.officialWebTextRechecked===undefined&&validHash(e.sourceSha256)&&validHash(e.renderSha256)&&validHash(e.transcriptSha256)&&noTextHash&&noReviewHash&&Number.isInteger(e.sourcePage)&&Number(e.sourcePage)>0&&Number.isInteger(e.printedPage)&&Number(e.printedPage)>0&&new URL(e.source).hostname==='www.ly.gov.tw'&&new URL(e.source).hash==='#page='+e.sourcePage;
 if(e.renderSha256!==undefined)return false;
 if(e.sourceType==='original_minutes')return e.originalRechecked===true&&e.officialWebTextRechecked===undefined&&validHash(e.sourceSha256)&&noReviewHash&&noTranscript&&noTextHash;
 if(e.sourceType==='official_session_report_original_rechecked')return e.originalRechecked===true&&e.officialWebTextRechecked===undefined&&validHash(e.sourceSha256)&&validHash(e.sourceTextSha256)&&noReviewHash&&noTranscript&&Number.isInteger(e.sourcePage)&&Number(e.sourcePage)>0&&new URL(e.source).hash==='#page='+e.sourcePage;
 if(e.sourceType==='official_gazette_previous_minutes_web_verified_transcription'||e.sourceType==='official_minutes_web_verified_transcription')return e.originalRechecked===false&&e.officialWebTextRechecked===true&&validHash(e.transcriptSha256)&&noOriginalHash&&noReviewHash&&noTextHash;
 if(e.originalRechecked!==false||e.officialWebTextRechecked!==undefined||!noTranscript||!noTextHash)return false;
 if(e.sourceType==='official_session_report_reviewed_transcription'||e.sourceType==='reviewed_official_minutes')return validHash(e.sourceSha256)&&noReviewHash;
 if(e.sourceType==='official_library_record_reviewed_transcription')return validHash(e.reviewExcerptSha256)&&noOriginalHash;
 if(e.sourceType==='official_gazette_previous_minutes')return validHash(e.sourceSha256)&&noReviewHash||validHash(e.reviewExcerptSha256)&&noOriginalHash;
 return false;
}
export function canonicalEvidence(x:unknown):unknown {
 if(Array.isArray(x))return x.map(canonicalEvidence);
 if(x&&typeof x==='object')return Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonicalEvidence(v)]));
 return x;
}
// Session 6 uses direct PPG minute originals rather than session-report books.
function validS6Evidence(e:Evidence,g:RecordGroup){
 const approved=approvedS6Sources[g.key];if(!approved)return false;
 const fields=['dates','source','sourceSha256','sourceTextSha256','transcriptSha256','sourceType','sourceFormat','meetingPage','scope','originalRechecked','competingVersions','roleFieldStatus','sourcePage','printedPage','rawSourcePageSha256','dateReconciliation','sourceParagraphStart','sourceParagraphEnd','partialRosterCoverage'] as const;
 const binding=Object.fromEntries(fields.filter(k=>e[k]!==undefined).map(k=>[k,e[k]]));
 if(JSON.stringify(canonicalEvidence(binding))!==JSON.stringify(canonicalEvidence(approved))||e.originalRechecked!==true||e.competingVersions!==null||e.officialWebTextRechecked!==undefined||e.reviewExcerptSha256!==undefined||e.renderSha256!==undefined||e.alternateOriginal!==undefined||!validHash(e.sourceSha256)||!validHash(e.sourceTextSha256)||!validHash(e.transcriptSha256)||!validUrl(e.meetingPage))return false;
 if(!e.roleFieldStatus||Object.keys(e.roleFieldStatus).length!==3||!(['present','observer','leave'] as Role[]).every(role=>['not_recorded','named_count_verified',...(role==='leave'?['named_no_declared_count']:[])].includes(e.roleFieldStatus![role]))||!['named_count_verified','named_no_declared_count'].includes(e.roleFieldStatus[e.role]))return false;
 if(g.kind==='ordinary_partial'){const part=e.partialRosterCoverage;if(!part||part.unverifiedScheduledDates.length!==1||part.unreconciledOtherOrdinalDates.length!==0||!part.unverifiedScheduledDates.every(d=>validDate(d,6)&&!e.dates.includes(d))||!validUrl(part.classificationSource))return false;const missing=new URL(part.classificationSource);if(missing.hostname!=='ppg.ly.gov.tw'||!/^\/ppg\/sittings\/\d{10}\/details$/.test(missing.pathname)||missing.searchParams.size!==1||missing.searchParams.get('meetingDate')!=='115/'+part.unverifiedScheduledDates[0].slice(5).replace('-','/'))return false;}else if(e.partialRosterCoverage!==undefined)return false;
 const u=new URL(e.source),mp=new URL(e.meetingPage!),attachment=u.pathname.match(/^\/ppg\/SittingAttachment\/download\/(\d{10})\/PPGB60500_(\d{4})_\d{5}_\d{7}_\d{4}\.(docx?|pdf)$/),sitting=mp.pathname.match(/^\/ppg\/sittings\/(\d{10})\/details$/);
 const code:Record<string,string>={'內政委員會':'4000','外交及國防委員會':'4100','經濟委員會':'4200','財政委員會':'2100','教育及文化委員會':'2300','交通委員會':'2400','司法及法制委員會':'4300','社會福利及衛生環境委員會':'4500'};
 if(u.hostname!=='ppg.ly.gov.tw'||mp.hostname!=='ppg.ly.gov.tw'||!attachment||!sitting||attachment[1]!==sitting[1]||attachment[2]!==code[g.committee]||attachment[3]!==e.sourceFormat||u.search||mp.hash||mp.searchParams.size!==1||(!e.dateReconciliation&&!e.dates.some(d=>mp.searchParams.get('meetingDate')==='115/'+d.slice(5).replace('-','/'))))return false;
 const correction=e.dateReconciliation;
 if(correction){if(g.key!=='ordinary_partial|外交及國防委員會|14'||e.source!=='https://ppg.ly.gov.tw/ppg/SittingAttachment/download/2026111737/PPGB60500_4100_20723_1151204_0004.doc'||mp.searchParams.get('meetingDate')!=='115/11/19'||e.dates.length!==1||e.dates[0]!=='2026-11-18'||correction.verifiedDate!=='2026-11-18'||correction.attachmentPageDate!=='2026-11-19'||correction.officialWeekday!=='星期三'||correction.otherDateVerified!==false||correction.disposition!=='weekday_typo_corroborated_date_only_other_date_unverified'||!validHash(correction.gazetteWordSha256)||!validHash(correction.gazetteEvidenceSha256)||![correction.officialMeetingPage,correction.officialQuestioningPage,correction.officialGazette,correction.gazetteWordOriginal].every(validUrl))return false;}else if(g.key==='ordinary_partial|外交及國防委員會|14')return false;
 if(e.sourceType==='official_meeting_minutes_pdf_original_rechecked')return e.sourceFormat==='pdf'&&g.key==='ordinary|內政委員會|1'&&Number.isInteger(e.sourcePage)&&e.sourcePage===1&&e.printedPage===1&&u.hash==='#page=1'&&validHash(e.rawSourcePageSha256)&&e.sourceParagraphStart===undefined&&e.sourceParagraphEnd===undefined;
 return e.sourceType==='official_meeting_minutes_word_original_rechecked'&&['doc','docx'].includes(e.sourceFormat??'')&&!u.hash&&e.sourcePage===undefined&&e.printedPage===undefined&&e.rawSourcePageSha256===undefined&&Number.isInteger(e.sourceParagraphStart)&&Number(e.sourceParagraphStart)>0&&Number.isInteger(e.sourceParagraphEnd)&&Number(e.sourceParagraphEnd)>=Number(e.sourceParagraphStart);
}

// The five separately frozen historical alternates have their own strict source contract.
function validAlternateEvidence(e:Evidence,g:RecordGroup,session:Session,personId:string){
 const approval=approvedAlternateSources[session+'|'+g.key] as {sourceBinding:unknown;scopedAliasApproval?:ScopedSourceAlias}|undefined;
 if(!approval||![2,4].includes(session)||e.originalRechecked!==true||e.competingVersions!==null||e.sourceFormat!=='doc'||e.officialWebTextRechecked!==undefined||e.reviewExcerptSha256!==undefined||e.renderSha256!==undefined||e.rawSourcePageSha256!==undefined||e.dateReconciliation!==undefined||e.alternateOriginal!==undefined||e.sourcePage!==undefined||e.printedPage!==undefined||!validHash(e.sourceSha256)||!validHash(e.sourceTextSha256)||!validHash(e.transcriptSha256)||!Number.isInteger(e.sourceParagraphStart)||!Number.isInteger(e.sourceParagraphEnd)||Number(e.sourceParagraphStart)<1||Number(e.sourceParagraphEnd)<Number(e.sourceParagraphStart))return false;
 const fields=['source','sourceType','sourceFormat','sourceSha256','sourceTextSha256','transcriptSha256','sourceParagraphStart','sourceParagraphEnd','dates','scope','originalRechecked','competingVersions','roleFieldStatus','meetingPage','partialRosterCoverage','currentGazetteCorroboration'] as const;
 const binding=Object.fromEntries(fields.filter(k=>e[k]!==undefined).map(k=>[k,e[k]]));
 if(JSON.stringify(canonicalEvidence(binding))!==JSON.stringify(canonicalEvidence(approval.sourceBinding))||!e.roleFieldStatus||Object.keys(e.roleFieldStatus).length!==3||!(['present','observer','leave'] as Role[]).every(r=>['not_recorded','named_count_verified'].includes(e.roleFieldStatus![r]))||e.roleFieldStatus[e.role]!=='named_count_verified')return false;
 const alias=approval.scopedAliasApproval;
 if(alias?.personId===personId){if(session!==4||g.key!=='ordinary|財政委員會|9'||e.role!=='present'||!e.sourceAlias||JSON.stringify(canonicalEvidence(e.sourceAlias))!==JSON.stringify(canonicalEvidence(alias))||alias.sourceName!=='吳秉睿'||alias.officialName!=='吳秉叡'||alias.scopeDate!=='2025-11-27'||!e.dates.includes(alias.scopeDate)||alias.officialWebTextIndependentlyRechecked!==true||!validUrl(alias.source)||!validUrl(alias.membershipSource)||!Number.isInteger(alias.sourcePrintedPage)||!Number.isInteger(alias.membershipRow))return false;}else if(e.sourceAlias!==undefined)return false;
 const u=new URL(e.source);
 if(u.hostname!=='ppg.ly.gov.tw'||u.hash||u.search)return false;
 if(g.kind==='ordinary_partial'){const partial=e.partialRosterCoverage;if(session!==2||!partial||!partial.classificationSources||!partial.unverifiedScheduledDates.length||partial.unreconciledOtherOrdinalDates.length||partial.classificationSources.length!==partial.unverifiedScheduledDates.length||partial.classificationSources[0].source!==partial.classificationSource)return false;const missing=partial.unverifiedScheduledDates;
 if(new Set(missing).size!==missing.length||!missing.every((dt,i)=>validDate(dt,session)&&!e.dates.includes(dt)&&partial.classificationSources![i].date===dt&&validUrl(partial.classificationSources![i].source)))return false;
 for(const p of partial.classificationSources){const z=new URL(p.source),roc=String(Number(p.date.slice(0,4))-1911)+'/'+p.date.slice(5).replace('-','/');if(z.hostname!=='ppg.ly.gov.tw'||!/^\/ppg\/sittings\/\d{10}\/details$/.test(z.pathname)||z.searchParams.size!==1||z.searchParams.get('meetingDate')!==roc)return false;}
 }else if(g.kind!=='ordinary'||session!==4||e.partialRosterCoverage!==undefined)return false;
 const code:Record<string,string>={'交通委員會':'2400','外交及國防委員會':'4100','經濟委員會':'4200'};
 if(e.sourceType==='official_meeting_minutes_word_original_rechecked'){if(session!==2||!validUrl(e.meetingPage)||e.currentGazetteCorroboration!==undefined)return false;const mp=new URL(e.meetingPage!),at=u.pathname.match(/^\/ppg\/SittingAttachment\/download\/(\d{10})\/PPGB60500_(\d{4})_\d{5}_\d{7}_\d{4}\.doc$/),sit=mp.pathname.match(/^\/ppg\/sittings\/(\d{10})\/details$/);return !!at&&!!sit&&at[1]===sit[1]&&at[2]===code[g.committee]&&mp.hostname==='ppg.ly.gov.tw'&&!mp.hash&&mp.searchParams.size===1&&e.dates.some(dt=>mp.searchParams.get('meetingDate')===String(Number(dt.slice(0,4))-1911)+'/'+dt.slice(5).replace('-','/'));}
 if(e.sourceType!=='official_gazette_previous_minutes_word_original_rechecked'||e.meetingPage!==undefined||!/^\/ppg\/PublicationBulletinDetail\/download\/communique1\/work\/\d{3}\/\d{2,3}\/LCIDC01_\d{7,8}_\d{5}\.doc$/.test(u.pathname))return false;
 if(session===2){const c=e.currentGazetteCorroboration;return g.key==='ordinary_partial|經濟委員會|3'&&!!c&&c.scope==='date_and_time_only'&&validUrl(c.source)!==undefined&&validHash(c.sha256)&&c.rawHeading.includes('113年10月7日（星期一）9時至14時55分');}
 return session===4&&g.key==='ordinary|財政委員會|9'&&e.currentGazetteCorroboration===undefined;
}

// Testable structural/source checks. The public loader always enforces the approved full-person payload digest.
export function validPersonEvidenceStructure(x:PersonEvidence,personId:string,session:Session){
 if(!x||x.personId!==personId||x.term!==11||x.session!==session||!Array.isArray(x.records)||!x.records.length)return false;
 const keys=new Set<string>();
 return x.records.every(g=>{
  if(!g||typeof g.key!=='string'||typeof g.committee!=='string'||!g.committee||g.committee.includes('|')||!['ordinary','ordinary_partial','joint','mixed_public_secret','mixed_public_secret_partial','secret_public_roster'].includes(g.kind)||!Number.isInteger(g.meeting)||g.meeting<1||g.key!==[g.kind,g.committee,g.meeting].join('|')||keys.has(g.key)||!Array.isArray(g.evidence)||!g.evidence.length||(session===1&&(!['ordinary','ordinary_partial','joint','mixed_public_secret'].includes(g.kind)||g.evidence.length!==1)||session===2&&(!['ordinary','ordinary_partial','mixed_public_secret','mixed_public_secret_partial'].includes(g.kind)||g.evidence.length!==1)||session===3&&(!['ordinary','mixed_public_secret','secret_public_roster'].includes(g.kind)||g.evidence.length!==1)||session===4&&(!['ordinary','mixed_public_secret','secret_public_roster'].includes(g.kind)||g.evidence.length!==1)||session===5&&!['ordinary','joint'].includes(g.kind)||session===6&&(!['ordinary','ordinary_partial','mixed_public_secret'].includes(g.kind)||g.evidence.length!==1)))return false;
  keys.add(g.key);
  const evidenceKeys=new Set<string>();const perDateEvidence=new Map<string,Evidence[]>();
  return g.evidence.every(e=>{
   if(!e||!['present','observer','leave'].includes(e.role)||!Array.isArray(e.dates)||!e.dates.length||new Set(e.dates).size!==e.dates.length||!e.dates.every(d=>validDate(d,session))||!validUrl(e.source)||!['single_day','shared_meeting_roster'].includes(e.scope)||e.scope!==(e.dates.length>1?'shared_meeting_roster':'single_day')||typeof e.originalRechecked!=='boolean'||(e.officialWebTextRechecked!==undefined&&typeof e.officialWebTextRechecked!=='boolean')||(e.competingVersions!==null&&typeof e.competingVersions!=='boolean')||!['listed','not_established'].includes(e.sessionMembershipSnapshot)||e.roleNote!==undefined&&typeof e.roleNote!=='string')return false;
   if(approvedAlternateSources[session+'|'+g.key]!==undefined)return validAlternateEvidence(e,g,session,personId);
   if(e.sourceAlias!==undefined||e.currentGazetteCorroboration!==undefined||e.partialRosterCoverage?.classificationSources!==undefined)return false;
   if(session===6)return validS6Evidence(e,g);
   if(e.rawSourcePageSha256!==undefined||e.dateReconciliation!==undefined)return false;
   const isPartial=g.kind==='mixed_public_secret_partial'||g.kind==='ordinary_partial';
   if(isPartial){const approved=g.kind==='ordinary_partial'?approvedS1Sources[g.key]:approvedS2Sources[g.key];if((g.kind==='ordinary_partial'?session!==1:session!==2)||!approved?.partialRosterCoverage||JSON.stringify(canonicalEvidence(e.partialRosterCoverage))!==JSON.stringify(canonicalEvidence(approved.partialRosterCoverage))||!e.partialRosterCoverage||!validUrl(e.partialRosterCoverage.classificationSource)||!e.partialRosterCoverage.unverifiedScheduledDates.every(d=>validDate(d,session)&&!e.dates.includes(d))||!e.partialRosterCoverage.unreconciledOtherOrdinalDates.every(d=>validDate(d,session)&&!e.dates.includes(d)))return false;}else if(e.partialRosterCoverage!==undefined)return false;
   const isWord=e.sourceType==='official_meeting_minutes_word_original_rechecked';
   if(e.alternateOriginal!==undefined&&(session!==1||!isWord))return false;
   if(!isWord&&[e.sourceFormat,e.sourceParagraphStart,e.sourceParagraphEnd,e.meetingPage].some(x=>x!==undefined))return false;
   if(session===5){if(isWord||!validS5Source(e))return false;
    const fields=['source','dates','sourceType','sourceSha256','sourceTextSha256','reviewExcerptSha256','originalRechecked','officialWebTextRechecked','transcriptSha256','sourcePage','printedPage','renderSha256','scope','competingVersions','roleFieldStatus'] as const;
    const source=Object.fromEntries(fields.filter(k=>e[k]!==undefined).map(k=>[k,e[k]]));
    if(!approvedS5Sources[g.key]?.some(b=>JSON.stringify(canonicalEvidence(b))===JSON.stringify(canonicalEvidence(source))))return false;
    if(e.sourceType==='official_session_report_original_visual_transcription'&&e.roleFieldStatus?.[e.role]!=='named_count_verified')return false;
    // Stable property order prevents a duplicate from bypassing comparison.
    const canonical=JSON.stringify(canonicalEvidence(e));
    if(evidenceKeys.has(canonical))return false;evidenceKeys.add(canonical);
    // Same document/version/date cannot establish two mutually exclusive roles.
    // Different source documents remain independent evidence, not merged attendance.
    for(const d of e.dates){
      const prior=perDateEvidence.get(d)??[];
      if(prior.some(p=>p.role!==e.role&&conflictingSourceVersions(p,e)))return false;prior.push(e);perDateEvidence.set(d,prior);
    }
    return true;
   }
   if(!hashAbsent(e.renderSha256))return false;
   const bind=(session===1?approvedS1Sources:session===2?approvedS2Sources:session===3?approvedS3Sources:approvedS4Sources)[g.key];
   if(!bind||e.source!==bind.source||e.sourcePage!==bind.sourcePage||e.printedPage!==bind.printedPage||e.transcriptSha256!==bind.transcriptSha256||e.dates.length!==bind.dates.length||!e.dates.every((d,i)=>d===bind.dates[i]))return false;
   if(!e.roleFieldStatus||Object.keys(e.roleFieldStatus).length!==3||!(['present','observer','leave'] as Role[]).every(role=>['not_recorded','named_count_verified',...(role==='leave'?['named_no_declared_count']:[])].includes(e.roleFieldStatus![role])))return false;
   if(isWord){
    if((session!==1&&session!==4)||g.kind!=='ordinary'||e.sourceType!==bind.sourceType||(session===1?e.competingVersions!==true:e.competingVersions!==null)||e.originalRechecked!==true||e.officialWebTextRechecked!==undefined||e.sourcePage!==undefined||e.printedPage!==undefined||e.reviewExcerptSha256!==undefined||!validHash(e.transcriptSha256)||!validHash(e.sourceSha256)||!validHash(e.sourceTextSha256)||e.roleFieldStatus[e.role]!=='named_count_verified')return false;
    const approved=session===1?approvedS1Sources[g.key]:approvedS4Sources[g.key];
    if(session===1){const alt=e.alternateOriginal,expected=approvedS1Sources[g.key]?.alternateOriginal;if(!alt||!expected||JSON.stringify(canonicalEvidence(alt))!==JSON.stringify(canonicalEvidence(expected))||!validUrl(alt.source)||!validHash(alt.sourceSha256)||!validHash(alt.sourceTextSha256)||new URL(alt.source).hostname!=='www.ly.gov.tw'||new URL(alt.source).hash!=='#page='+alt.sourcePage||alt.declaredObserverCount===alt.parsedObserverCount)return false;}
    if(!approved||!['doc','docx'].includes(e.sourceFormat??'')||e.sourceFormat!==approved.sourceFormat||!Number.isInteger(e.sourceParagraphStart)||!Number.isInteger(e.sourceParagraphEnd)||Number(e.sourceParagraphStart)<1||Number(e.sourceParagraphEnd)<Number(e.sourceParagraphStart)||e.sourceParagraphStart!==approved.sourceParagraphStart||e.sourceParagraphEnd!==approved.sourceParagraphEnd||e.meetingPage!==approved.meetingPage||!validUrl(e.meetingPage)||e.sourceSha256!==approved.sourceSha256||e.sourceTextSha256!==approved.sourceTextSha256)return false;
    const u=new URL(e.source),mp=new URL(e.meetingPage!),attachment=u.pathname.match(session===1?/^\/ppg\/SittingAttachment\/download\/(\d{10})\/PPGB60500_4200_20869_\d{7}_\d{4}\.(doc)$/:/^\/ppg\/SittingAttachment\/download\/(\d{10})\/PPGB60500_2100_20988_\d{7}_\d{4}\.(docx?)$/),sitting=mp.pathname.match(/^\/ppg\/sittings\/(\d{10})\/details$/);
    return u.hostname==='ppg.ly.gov.tw'&&mp.hostname==='ppg.ly.gov.tw'&&!u.hash&&!u.search&&!mp.hash&&!!attachment&&!!sitting&&attachment[1]===sitting[1]&&attachment[2]===e.sourceFormat&&mp.searchParams.size===1&&(session===1?/^113\/\d{2}\/\d{2}$/:/^11[45]\/\d{2}\/\d{2}$/).test(mp.searchParams.get('meetingDate')??'');
   }
   if(e.competingVersions!==null||e.sourceType!==bind.sourceType||!validHash(e.transcriptSha256)||!hashAbsent(e.reviewExcerptSha256)||!Number.isInteger(e.sourcePage)||Number(e.sourcePage)<=0||!Number.isInteger(e.printedPage)||Number(e.printedPage)<=0||new URL(e.source).hash!=='#page='+e.sourcePage||!e.roleFieldStatus||!['named_count_verified','named_no_declared_count'].includes(e.roleFieldStatus[e.role]))return false;
   if(e.sourceType==='official_session_report_original_rechecked')return e.originalRechecked===true&&e.officialWebTextRechecked===undefined&&new URL(e.source).hostname==='www.ly.gov.tw'&&validHash(e.sourceSha256)&&e.sourceSha256===bind.sourceSha256&&validHash(e.sourceTextSha256)&&e.sourceTextSha256===bind.sourceTextSha256;
   return e.originalRechecked===false&&e.officialWebTextRechecked===true&&['official_library_session_report_web_text_rechecked','official_gazette_previous_minutes_web_verified_transcription'].includes(e.sourceType)&&hashAbsent(e.sourceSha256)&&hashAbsent(e.sourceTextSha256)&&['lis.ly.gov.tw','ppg.ly.gov.tw'].includes(new URL(e.source).hostname);
  })
 })
}

export async function validPersonEvidence(x:PersonEvidence,personId:string,session:Session){
 if(!validPersonEvidenceStructure(x,personId,session))return false;
 {const expected=(session===6?approvedS6PersonHashes:session===1?approvedS1PersonHashes:session===2?approvedS2PersonHashes:session===3?approvedS3PersonHashes:session===4?approvedS4PersonHashes:approvedS5PersonHashes)[personId];if(!expected)return false;try{const bytes=new TextEncoder().encode(JSON.stringify(x));const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(actual!==expected)return false;}catch{return false;}}
 return true;
}
