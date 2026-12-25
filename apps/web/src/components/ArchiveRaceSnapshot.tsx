
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { mobileOfficialResults } from '../data/mobileOfficialResults';
import { loadOfficial2026RaceResult } from '../lib/official2026RaceResults';
import type { OfficialRaceResult } from '../lib/officialRaceResult';
import { useI18n } from '../i18n';
import type { BallotMapping } from '../types/ballot';

// A reviewed static snapshot is not a substitute for the full public-data provider.
export function ArchiveRaceSnapshot({mapping,onRetry}:{mapping:BallotMapping,onRetry:()=>void}){
 const {language}=useI18n(),en=language==='en';
 const [state,setState]=useState<{loading:boolean;result:OfficialRaceResult|null;failed:boolean}>({loading:true,result:null,failed:false});
 useEffect(()=>{let active=true;void loadOfficial2026RaceResult(mapping.id,mapping.countyCode)
  .then(result=>{if(active)setState({loading:false,result,failed:false})})
  .catch(()=>{if(active)setState({loading:false,result:null,failed:true})});return()=>{active=false}},[mapping]);
 const notice=mobileOfficialResults.find(r=>r.mappingId===mapping.id);
 return <section className="archive-directory archive-dir-elections" data-archive-race-snapshot>
  <nav className="mb-2 text-sm text-accent"><Link to="/elections">{en?'Elections':'選舉與選區'}</Link> / {mapping.constituencyName}</nav>
  <header className="archive-page-heading"><p>{en?'2026 official snapshot':'2026 中選會開票資料'}</p><h1>{mapping.constituencyName} {mapping.office==='mayor'?(en?'Mayor':'縣市長'):''}</h1><p>{mapping.source.rawScope}</p></header>
  <p className="archive-panel my-3 text-sm" role="status">{en?'The full race record could not be loaded. This is the reviewed official source snapshot, not a current officeholder list. Candidate profiles and comparison are unavailable here.':'選區完整資料尚未載入。目前僅呈現已核對的官方開票快照，不代表現任名單；人物與候選人比較暫不提供。'} <button type="button" onClick={onRetry} className="ml-2 underline text-accent">{en?'Retry full record':'重試完整資料'}</button></p>
  {notice?.declaration&&<div className="archive-panel mb-3"><p className="text-sm font-semibold">{en?'Official winners declaration':'正式當選公告'} · {notice.declaration.notice.issuedOn}</p><p>{notice.declaration.winners.map(w=>w.name).join('、')}</p><a href={notice.declaration.notice.url} target="_blank" rel="noreferrer" className="text-accent underline text-sm">{en?'Official proclamation':'公告原文'} ↗</a></div>}
  {notice?.recount&&<p className="mb-3 text-sm"><a className="text-accent underline" href={notice.recount.url} target="_blank" rel="noreferrer">{en?'Separate recount record':'驗票紀錄'} ↗</a> · {notice.recount.issuedOn}</p>}
  <div className="archive-panel">
   {state.loading?<p role="status">{en?'Loading verified snapshot…':'載入官方開票快照…'}</p>:state.result?<>
    {state.result.rows.slice().sort((a,b)=>b[2]-a[2]).map(([number,name,votes,rate])=><div key={number} className="grid grid-cols-[1fr_auto] gap-2 border-b border-line/60 py-3 text-sm"><strong>{number} · {name}</strong><span className="tabular-nums">{votes.toLocaleString(language)} {en?'votes':'票'} · {rate.toFixed(2)}%</span></div>)}
    <a className="mt-3 inline-block text-accent underline" href={state.result.source} target="_blank" rel="noreferrer">{en?'Official tally source':'中選會開票來源'} ↗</a>
   </>:<p>{state.failed?(en?'Could not load the checked snapshot.':'開票快照載入失敗。'):(en?'No checked snapshot for this district.':'此選區尚未收錄已核對快照。')}</p>}
  </div>
 </section>
}
