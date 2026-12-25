import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import data from '../data/reviewed-wu-pledge-evidence.json';
import {ReviewedPledgeWrittenSession5,ReviewedPledgeWrittenSession5Note} from './ReviewedPledgeWrittenSession5';
import { reviewedActionBindingsMatch, reviewedPledgeLinks, reviewedPledgeGroups, type ReviewedPledgeLink } from './reviewedPledgeEvidenceGate';

export function ReviewedPledgeEvidenceNote({includeWritten=false}:{includeWritten?:boolean}={}) {
  const {language}=useI18n(), en=language==='en';
  return <><p data-reviewed-pledge-note className="mt-2 text-xs leading-5 text-slate-400">
    {en
      ?  `Term 11, session 6, reviewed official source sample: ${data.coverage.verifiedClips}/${data.coverage.totalClips} speeches and ${data.coverage.verifiedBills}/${data.coverage.totalBills} named bill records checked. Relevant actions are not proof of fulfillment; other items are not fully assessed. This does not affect participation results.`
      : `第11屆第6會期官方原件核對樣本：發言 ${data.coverage.verifiedClips}/${data.coverage.totalClips}、具名提案／連署原件 ${data.coverage.verifiedBills}/${data.coverage.totalBills}。相關行動不是履約證明；其他政見尚未完整核對，與民眾參與結果分開。`}
  </p>{includeWritten?<ReviewedPledgeWrittenSession5Note/>:null}</>;
}

function SourceLink({href,label}:{href:string;label:string}) {
  return <a href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center text-accent underline underline-offset-2 break-words focus-visible:outline focus-visible:outline-accent">{label}</a>;
}

function EvidenceCard({item,en}:{item:ReviewedPledgeLink;en:boolean}) {
  const speech=item.kind==='speech';
  return <article data-reviewed-action={item.id} data-reviewed-relevance={item.relation} data-reviewed-role={item.kind==='bill'?item.role:undefined} className="min-w-0 rounded border border-white/10 p-2">
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className={item.relation==='direct'?'text-cyan-200':'text-amber-200'}>{item.relation==='direct'?(en?'Directly related':'直接相關'):(en?'Partly related':'部分相關')}</span>
      <span>{speech?(en?'Verified questioning':'原件核實質詢'):(item.role==='proposer'?(en?'Named proposer':'具名提案人'):(en?'Named cosignatory':'具名連署人'))}</span>
    </div>
    <h4 className="mt-1 font-semibold text-sm leading-5 break-words">{en?item.titleEn:item.titleZh}</h4>
    <p className="mt-1 text-xs leading-5">
      {speech
        ? <>{item.date} {item.timeStart?.slice(0,5)}–{item.timeEnd?.slice(0,5)}</>
        : <>{en?'Actual filing date unverified; document printed ':'實際提案日期未核；原件印發 '}{item.printedDate}
            {' · '}{en?'Status snapshot ':'狀態快照 '}{item.statusDate}{': '}
            {en?(item.status==='交付審查'?'Referred for review':item.status==='排入院會'?'Listed for plenary consideration':'Unknown status'):item.status}</>}
    </p>
    <p className="mt-1 text-xs leading-5">{en?item.summaryEn:item.summaryZh}</p>
    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-2 text-xs">
      <SourceLink href={item.recordUrl} label={speech?(en?'Official speech record':'官方發言紀錄'):(en?'Official bill':'官方議案')}/>
      {item.kind==='speech'&&item.videoUrl&&<SourceLink href={item.videoUrl} label={en?'Video':'影片'}/>}
      <SourceLink href={item.sourceUrl} label={en?'Reviewed original':'核對原件'}/>
      {item.kind==='bill'&&<SourceLink href={item.roleSourceUrl} label={en?'Original role page':'原件具名身分頁'}/> }
      {item.kind==='bill'&&<SourceLink href={item.printedDateSourceUrl} label={en?'Printed date source':'原件印發日期頁'}/> }
      {item.kind==='speech'&&item.sourceIndex&&<SourceLink href={item.sourceIndex} label={en?'Gazette index':'公報目錄'}/>}
    </div>
    <p className="mt-1 text-xs text-slate-400">{en?item.locatorEn:item.locatorZh}</p>
    <p className="mt-1 text-xs text-slate-400">{en?'Fulfillment not established':'尚未證實履約'}</p>
  </article>;
}

// Only load the canonical validated action shard once a linked row is expanded;
// individual evidence stays hidden on error; independent coverage note is separate.
function ReviewedPledgeEvidenceSession6({ordinal}:{ordinal:number}) {
  const links=reviewedPledgeLinks(ordinal),{language}=useI18n(),en=language==='en';
  const summaryRef=useRef<HTMLElement>(null);
  const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0);
  const [state,setState]=useState<'initial'|'loading'|'ready'|'failed'>('initial');
  useEffect(()=>{
    if(!links.length||!open||state==='ready')return;
    let active=true;const ctrl=new AbortController();setState('loading');
    (async()=>{
      try {
        const [{validActionEvidence},{approvedActionPersonHashes},res]=await Promise.all([
          import('./legislativeActionEvidenceValidation'),
          import('../data/archive-legislative-actions-session6-person-hashes'),
          fetch('/legislative-actions/v1/session-6/'+encodeURIComponent(data.personId)+'.json',{signal:ctrl.signal}),
        ]);
        if(!res.ok||approvedActionPersonHashes[data.personId]!==data.actionShardHash)throw Error('source mismatch');
        const payload:unknown=await res.json();
        if(!await validActionEvidence(payload,data.personId,ctrl.signal)||!reviewedActionBindingsMatch(payload))throw Error('source mismatch');
        if(active)setState('ready');
      }catch{if(active)setState('failed');}
    })();
    return()=>{active=false;ctrl.abort();};
  },[open,attempt,ordinal]); // retry/expand; ordinal component keyed by original pledge row
  if(!links.length)return null;
  return <details data-reviewed-pledge={ordinal} className="mt-2 min-w-0 rounded border border-white/10 p-2" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary aria-label={en?`Pledge ${ordinal}: Reviewed action evidence`:`政見第 ${ordinal} 項：已核對行動證據`} ref={summaryRef} className="min-h-11 cursor-pointer text-xs font-medium text-accent hover:text-white focus-visible:outline focus-visible:outline-accent">{en?'Reviewed action evidence':'已核行動線索'}</summary>
    {open&&(state==='ready'?<div className="mt-2 space-y-2" data-reviewed-ready>
      {reviewedPledgeGroups(ordinal).map(entry=>'link' in entry?<EvidenceCard key={entry.key} item={entry.link} en={en}/>:<section key={entry.key} data-reviewed-bill-group={entry.group.id} className="min-w-0 rounded border border-white/10 p-2">
        <h4 className="text-sm font-semibold break-words">{en?entry.group.titleEn:entry.group.titleZh}</h4>
        <p className="text-xs text-slate-400">{entry.variants.length} {en?(entry.group.type==='competing-variants'?'competing drafts':'related drafts'):(entry.group.type==='competing-variants'?'個不同方案':'件相關草案')}</p>
        <div className="mt-2 space-y-2">{entry.variants.map(item=><EvidenceCard key={item.id} item={item} en={en}/>)}</div>
      </section>)}
    </div>:state==='failed'?<div className="mt-2 text-xs text-rose-300" role="alert" data-reviewed-failed>
      {en?'Source could not be verified; evidence hidden.':'來源核驗失敗，未顯示行動證據。'} <button type="button" className="min-h-11 underline text-accent focus-visible:outline focus-visible:outline-accent" onClick={()=>{summaryRef.current?.focus();setAttempt(v=>v+1)}}>{en?'Retry':'重試'}</button>
    </div>:<p className="mt-2 text-xs" role="status">{en?'Verifying source…':'核驗來源中…'}</p>)}
  </details>;
}

export function ReviewedPledgeEvidence({ordinal,includeWritten=false}:{ordinal:number;includeWritten?:boolean}){
  return <><ReviewedPledgeEvidenceSession6 ordinal={ordinal}/>{includeWritten?<ReviewedPledgeWrittenSession5 key={"s5-"+ordinal} ordinal={ordinal}/>:null}</>;
}
