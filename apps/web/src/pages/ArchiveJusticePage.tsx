
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArchiveDirectory, ArchivePerson } from '../components/ArchiveDirectory';
import { useI18n } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import type { PublicSearchResult, PublicJudicialDirectoryRow } from '../lib/publicDataProvider';
import type { PublicPersonProfile } from '../types/publicViews';
import { sensitivePublicClaims } from '../lib/sensitivePublicClaims';
import { legalRecordPresentation, legalCaseClassification } from '../lib/legalRecordPresentation';
import { LegalRecordSummary } from '../components/LegalRecordSummary';
import { JudicialEvidenceLinks } from '../components/JudicialEvidenceLinks';

const courtUrl=(url:string|null)=>{try{const u=new URL(url??'');return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(u.hostname==='judicial.gov.tw'||u.hostname.endsWith('.judicial.gov.tw'));}catch{return false}};
// The indexed case stage is procedural metadata, not a finding of guilt. New reviewed civil stages require the full validated claim for an outcome; directory stage-only rows use a neutral label.
const judicialStageLabel=(stage:string|null,en:boolean)=>{
 const labels:Record<string,[string,string]>={
 'criminal_judgment':['刑事判決（確定狀態未明）','Criminal judgment (finality unknown)'],
 'criminal_procedural_order':['刑事程序裁定（非實體判決）','Criminal procedural order (not a merits judgment)'],
 'prosecution_terminated_due_death':['公訴不受理（被告死亡）','Prosecution not accepted (defendant deceased)'],
 'criminal_prosecution_not_accepted_withdrawal':['公訴不受理（撤回告訴）','Prosecution not accepted (complaint withdrawn)'],
 'criminal_judgment_first_instance':['一審刑事判決','First-instance criminal judgment'],
 'acquitted_final':['無罪裁判（所列範圍確定）','Acquittal (listed scope final)'],
 'criminal_acquittal_final':['無罪裁判（所列範圍確定）','Acquittal (listed scope final)'],
 'acquitted_non_final':['無罪裁判','Acquittal judgment'],
 'criminal_acquittal_non_final':['無罪裁判','Acquittal judgment'],
 'criminal_judgment_final':['刑事判決（確定）','Final criminal judgment'],
 'criminal_judgment_non_final':['刑事判決（未確定）','Non-final criminal judgment'],
 'criminal_judgment_appellate_non_final':['上訴審刑事判決（未確定）','Non-final appellate criminal judgment'],
 'election_invalidated_final':['選舉無效類判決（確定）','Final election invalidation judgment'],
 'election_action_dismissed_finality_unknown':['民事選舉裁判（詳見裁判內容）','Civil election judgment (see judgment details)'],
 'election_winner_action_dismissed_finality_unknown':['民事選舉裁判（詳見裁判內容）','Civil election judgment (see judgment details)'],
 'election_winner_action_dismissed_final':['民事選舉裁判（詳見裁判內容）','Civil election judgment (see judgment details)'],
 'election_winner_invalidated_reviewed_final':['民事選舉裁判（詳見裁判內容）','Civil election judgment (see judgment details)'],
 'election_invalidated_non_final':['選舉無效類判決（未確定）','Non-final election invalidation judgment'],
 };
 return (stage&&Object.prototype.hasOwnProperty.call(labels,stage)?labels[stage][en?1:0]:null)||(en?'Court record':'法院紀錄');
};
type Selection={personId:string,claimId?:string,sourceUrl?:string};
type ProfileState={status:'idle'|'loading'|'ready'|'missing'|'error',person:PublicPersonProfile|null};
const personIdFromResult=(result:PublicSearchResult)=>{
 const match=/^\/people\/([^/?#]+)$/.exec(result.href??'');
 if(!match)return null;
 try{const id=decodeURIComponent(match[1]);return /^[A-Za-z0-9-]+$/.test(id)?id:null}catch{return null}
};
const emptyProfile:ProfileState={status:'idle',person:null};

export function ArchiveJusticePage(){
 const {language,t}=useI18n(),en=language==='en',[params]=useSearchParams();
 const [q,setQ]=useState(params.get('q')??''),[results,setResults]=useState<PublicSearchResult[]>([]);
 const [selected,setSelected]=useState<Selection|null>(null),[profile,setProfile]=useState<ProfileState>(emptyProfile),[profileRetry,setProfileRetry]=useState(0);
 const [searchLoading,setSearchLoading]=useState(false),[searchError,setSearchError]=useState(false),[searchRetry,setSearchRetry]=useState(0);
 const [directory,setDirectory]=useState<PublicJudicialDirectoryRow[]>([]),[directoryPage,setDirectoryPage]=useState(1),[directoryError,setDirectoryError]=useState(false),[directoryLoading,setDirectoryLoading]=useState(false),[directoryMore,setDirectoryMore]=useState(false),[directoryRetry,setDirectoryRetry]=useState(0);
 const profileRef=useRef<HTMLElement>(null);
 const hasDirectory=typeof publicDataProvider.loadJudicialDirectory==='function';
 const select=(next:Selection)=>{setProfile({status:'loading',person:null});setSelected(next);setProfileRetry(v=>v+1)};
 useEffect(()=>{let alive=true;if(!hasDirectory)return;setDirectoryLoading(true);setDirectoryError(false);setDirectory([]);setDirectoryMore(false);const timer=setTimeout(()=>{void publicDataProvider.loadJudicialDirectory!(q,directoryPage,24).then(r=>{if(alive){setDirectory(r.slice(0,24).filter(row=>courtUrl(row.source_url)));setDirectoryMore(directoryPage<400&&r.length>24)}}).catch(()=>{if(alive)setDirectoryError(true)}).finally(()=>{if(alive)setDirectoryLoading(false)})},200);return()=>{alive=false;clearTimeout(timer)}},[q,directoryPage,hasDirectory,directoryRetry]);
 useEffect(()=>{setQ(params.get('q')??'');setDirectoryPage(1)},[params]);
 useEffect(()=>{setSelected(null);setProfile(emptyProfile)},[q]);
 useEffect(()=>{let alive=true;setResults([]);setSearchError(false);if(q.trim().length<2){setSearchLoading(false);return}setSearchLoading(true);const timer=setTimeout(()=>{void publicDataProvider.searchPublicRecords(q.trim()).then(r=>{if(alive)setResults(r.filter(x=>x.type==='person'&&personIdFromResult(x)!==null))}).catch(()=>{if(alive)setSearchError(true)}).finally(()=>{if(alive)setSearchLoading(false)})},200);return()=>{alive=false;clearTimeout(timer)}},[q,searchRetry]);
 useEffect(()=>{if(!selected)return;let alive=true;setProfile({status:'loading',person:null});void publicDataProvider.loadPersonProfiles([selected.personId],true).then(r=>{if(alive){const person=r.find(p=>p.person.person_id===selected.personId)??null;setProfile(person?{status:'ready',person}:{status:'missing',person:null})}}).catch(()=>{if(alive)setProfile({status:'error',person:null})});return()=>{alive=false}},[selected,profileRetry]);
 useEffect(()=>{if(selected&&profile.status!=='idle'&&profile.status!=='loading')profileRef.current?.scrollIntoView({block:'nearest',behavior:'instant'})},[selected,profile.status]);
 const person=profile.person;
 const claims=person?sensitivePublicClaims(person.public_claims.filter(c=>c.claim_type==='legal_case'&&c.person_id===person.person.person_id&&courtUrl(c.source_url))):[];
 const visible=selected?.claimId?claims.filter(c=>c.claim_id===selected.claimId&&c.source_url===selected.sourceUrl):claims;
 return <ArchiveDirectory number="05" theme="justice" title={en?'Judicial records':'司法紀錄'} description={en?'Find a person, then read only reviewed public court records.':'先確認人物，再查看經公開審核的法院紀錄。紀錄不等於有罪。'}>
 <div className="archive-panel"><input className="archive-search-field" type="search" value={q} onChange={e=>{setQ(e.target.value);setDirectoryPage(1)}} aria-label={en?'Search person or case':'搜尋人物姓名或案號'} placeholder={en?'Name or case number':'姓名／案號'}/><p className="mt-2 text-xs text-slate-400">{hasDirectory?(en?'Only reviewed public court records are listed.':'依即時公開審核狀態列法院來源，不代表所有案件。'):(en?'This isolated preview has no live judicial directory. Use the person search.':'隔離驗收尚未連線完整司法索引，可用人物查詢。')}</p></div>
 {hasDirectory&&<section className="archive-panel mt-3"><p className="text-sm">{directoryLoading?(en?'Loading directory…':'載入公開司法紀錄…'):directoryError?(en?'Directory unavailable; use person search.':'司法索引暫時無法載入，仍可依人物查詢。'):directory.length?(directory.length+' '+(en?'records on this page':'筆本頁紀錄')):(en?'No publicly listed records.':'本站尚未收錄符合條件的可公開紀錄。')}</p>{directoryError&&<button className="archive-action" onClick={()=>setDirectoryRetry(x=>x+1)}>{en?'Retry directory':'重試司法索引'}</button>}{directory.map(r=><article key={r.claim_id} data-judicial-claim={r.claim_id} className="flex flex-wrap gap-3 justify-between items-center border-t border-line py-3"><ArchivePerson name={r.person_name} personId={r.person_id} meta={[judicialStageLabel(r.case_stage,en),r.judgment_date,r.case_number].filter(Boolean).join(' · ')}/><div className="flex gap-2"><button className="archive-action" onClick={()=>select({personId:r.person_id,claimId:r.claim_id,sourceUrl:r.source_url})}>{en?'Read record':'查看紀錄'}</button><a className="text-accent self-center" href={r.source_url} rel="noreferrer" target="_blank">{en?'Official source':'法院來源'} ↗</a></div></article>)}<div className="flex justify-center gap-3 mt-2"><button className="archive-action" disabled={directoryPage===1||directoryLoading} onClick={()=>setDirectoryPage(p=>p-1)}>{en?'Previous':'上一頁'}</button><span className="self-center">{directoryPage}</span><button className="archive-action" disabled={!directoryMore||directoryLoading||directoryPage>=400} onClick={()=>setDirectoryPage(p=>Math.min(400,p+1))}>{en?'Next':'下一頁'}</button></div></section>}
 {searchLoading&&<p role="status" className="my-3">{en?'Searching people…':'搜尋人物中…'}</p>}{searchError&&<p role="alert" className="my-3">{en?'Could not search public people.':'人物查詢失敗。'} <button className="archive-action" onClick={()=>setSearchRetry(x=>x+1)}>{en?'Retry search':'重試搜尋'}</button></p>}
 {results.length>0&&<div className="archive-panel my-3"><p className="text-xs text-slate-400">{en?'Browse all reviewed records for a person':'依人物查看其已核公開紀錄'}</p>{results.map(r=><button key={r.id} type="button" onClick={()=>{const id=personIdFromResult(r);if(id)select({personId:id})}} className="block w-full text-left p-3 border-b border-line hover:bg-panel-alt"><strong>{r.title}</strong><small className="ml-2 text-slate-400">{r.subtitle}</small></button>)}</div>}
 {selected&&<section ref={profileRef} className="archive-panel my-3" aria-label={en?'Selected judicial record':'選取的司法紀錄'}>
  {profile.status==='loading'&&<p role="status">{en?'Loading reviewed record…':'載入已核公開紀錄…'}</p>}
  {(profile.status==='error'||profile.status==='missing')&&<p role="alert">{profile.status==='missing'?(en?'The public profile is unavailable.':'目前無法取得該人物公開資料。'):(en?'Could not load the public record.':'公開紀錄載入失敗。')} <button className="archive-action" onClick={()=>setProfileRetry(x=>x+1)}>{en?'Retry record':'重試紀錄'}</button></p>}
  {person&&<><ArchivePerson personId={person.person.person_id} name={person.person.name} meta={en?'Reviewed public records':'已核公開紀錄'}/><Link className="text-accent underline" to={'/people/'+person.person.person_id}>{en?'Full profile':'完整人物頁'}</Link>{selected.claimId&&<button type="button" className="archive-action ml-2" onClick={()=>select({personId:person.person.person_id})}>{en?'All reviewed records for this person':'查看此人物全部公開法院紀錄'}</button>}
   {visible.length===0?<p className="my-4">{selected.claimId?(en?'The selected record is no longer available in the current reviewed projection.':'所選紀錄目前已不在可公開審核資料中。'):(en?'No publicly listed court records on this site; this does not establish absence of records.':'本站尚未收錄可公開的法院紀錄，不代表沒有司法紀錄。')}</p>:visible.map(claim=>{const p=legalRecordPresentation(claim.claim_value,claim.claim_json,{claimId:claim.claim_id,personId:claim.person_id,sourceUrl:claim.source_url}),classification=legalCaseClassification(claim.claim_json,p);return <details className="border-t border-line p-3" key={claim.claim_id} open={selected.claimId===claim.claim_id?true:undefined}><summary className="cursor-pointer">{en?'Court record':'法院紀錄'} · {p.judgmentDate||(en?'Judgment date not listed':'裁判日期未收錄')}</summary><LegalRecordSummary legal={p} classification={classification} documentStatus={t(`person.legal.status.${classification.status}`)}/>{p.requiresMixed&&!p.scopedHistoricalResult?null:<JudicialEvidenceLinks claimJson={claim.claim_json} primary={claim.source_url} english={en}/>}<a className="underline text-accent" href={claim.source_url!} rel="noreferrer" target="_blank">{en?'Court source':'法院原始來源'} ↗</a></details>})}</>}
 </section>}
 </ArchiveDirectory>
}
