import {useEffect,useRef,useState} from 'react';
import {useI18n} from '../i18n';
import {writtenEvidenceData as data,writtenPledgeEvidenceLinks,writtenPledgeBindingsMatch,writtenEvidenceAvailable,writtenEditorialDigestMatches,type WrittenEvidenceEntry} from './reviewedPledgeWrittenSession5Gate';

export function ReviewedPledgeWrittenSession5Note(){
  const {language}=useI18n(),en=language==='en';
  if(!writtenEvidenceAvailable())return null;
  return <p data-reviewed-written-s5-note className="mt-2 text-xs leading-5 text-slate-400">{en?'Term 11, session 5. Previous review covered 31 official source records and their index entries. There are 22 written associations, 3 supplements to existing oral questioning and 2 gazette-only associations. These figures do not establish distinct actions or fulfillment. Audiovisual content and timing remain unverified.':'第11屆第5會期：已核對31份官方原始資料及其索引。22筆書面關聯、3筆既有口頭質詢之書面補充、2筆僅限公報的關聯。以上均不代表獨立行動數或政見履約，影音內容及時間尚未核實。'}</p>;
}
function WrittenCard({item,en}:{item:WrittenEvidenceEntry;en:boolean}){
  const gazette=item.sourceKind==='official_gazette_only',clock=item.clockPrecision,supplement=item.priorOralLink!==null;
  const locator=gazette?(en?'PDF page '+item.page+' (printed page '+item.printedPage+')':'PDF 第'+item.page+'頁（印刷第'+item.printedPage+'頁）'):(en?'Reviewed transcript lines: ':'本次核對逐字稿分行：')+item.lineRanges.map(r=>r.from===r.to?String(r.from):r.from+'–'+r.to).join(', ');
  const responseLocator=item.responseLineRanges.length?(en?' (response lines ':'（回應分行 ')+item.responseLineRanges.map(r=>r.from===r.to?String(r.from):r.from+'–'+r.to).join(', ')+(en?')':'）'):'';
  return <article data-reviewed-written-s5-entry={item.id} data-reviewed-existing-oral={supplement?item.priorOralLink?.source:undefined} data-reviewed-written-source={item.sourceKind} data-reviewed-written-relevance={item.relation} className="min-w-0 rounded border border-white/10 p-2">
    <div className="flex flex-wrap gap-2 text-xs"><span className={item.relation==='direct'?'text-cyan-200':'text-amber-200'}>{item.relation==='direct'?(en?'Directly related':'直接相關'):(en?'Partly related':'部分相關')}</span><span>{gazette?(en?'Official gazette only':'僅公報原文'):(supplement?(en?'Written supplement to existing oral questioning · No additional action':'既有院會口頭質詢之書面補充（不另計行動）'):(en?'Official written record':'官方書面紀錄'))}</span></div>
    <p className="mt-1 text-xs">{item.date}</p>
    <p className="mt-1 text-sm leading-5 break-words">{en?item.summaryEn:item.summaryZh}</p>
    {item.responseZh&&<p className="mt-1 text-xs leading-5 break-words">{en?'Agency response: ':'機關回應：'}{en?item.responseEn:item.responseZh}{responseLocator}</p>}
    <div className="mt-2 flex flex-wrap gap-3 text-xs">{item.priorOralLink&&<a href={item.priorOralLink.source} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center text-accent underline break-words focus-visible:outline focus-visible:outline-accent">{en?'Existing oral record (parent reference)':'既有院會口頭質詢（主紀錄）'}</a>}<a href={item.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 max-w-full items-center text-accent underline break-words focus-visible:outline focus-visible:outline-accent">{gazette?(en?'Official gazette original':'官方公報原件'):supplement?(en?'Supplemental written transcript':'補充官方逐字稿'):(en?'Official written transcript':'官方逐字稿')}</a></div>
    <p className="text-xs text-slate-400">{locator}</p>
    <p className="text-xs text-slate-400">{gazette?(en?'Gazette source only; video alignment is unverified.':'限公報原文，影音對位尚未核實。'):clock==='missing'?(en?'No time printed in the transcript; video alignment unverified.':'原文未標發言時間，影音對位尚未核實。'):clock==='hour'?(en?'Only the hour is printed; video alignment unverified.':'原文僅標小時，影音對位尚未核實。'):(en?'Written record; video content and timing not verified.':'依官方書面紀錄整理，未核對影音內容及發言時間。')}</p>
    <p className="mt-1 text-xs text-slate-400">{en?'Not a distinct-action count or proof of fulfillment.':'不另計獨立行動，尚未證實履約。'}</p>
  </article>;
}
export function ReviewedPledgeWrittenSession5({ordinal}:{ordinal:number}){
  const links=writtenPledgeEvidenceLinks(ordinal),{language}=useI18n(),en=language==='en';
  const summaryRef=useRef<HTMLElement>(null);
  const [open,setOpen]=useState(false),[attempt,setAttempt]=useState(0),[state,setState]=useState<'initial'|'loading'|'ready'|'failed'>('initial');
  useEffect(()=>{
    if(!open||!links.length||state==='ready')return;
    const ctrl=new AbortController();let active=true;setState('loading');
    (async()=>{try{
      const url='/legislative-actions/v1/session-5/'+encodeURIComponent(data.personId);
      const [{validActionEvidenceSession5},res,proofRes]=await Promise.all([import('./legislativeActionEvidenceValidationSession5'),fetch(url+'.json',{signal:ctrl.signal}),fetch(url+'.proof.json',{signal:ctrl.signal})]);
      if(!res.ok||!proofRes.ok)throw Error('source unavailable');
      const [p,proof]:unknown[]=await Promise.all([res.json(),proofRes.json()]);
      if(!await writtenEditorialDigestMatches()||!await validActionEvidenceSession5(p,proof,data.personId,ctrl.signal)||!writtenPledgeBindingsMatch(p,proof))throw Error('binding mismatch');
      if(active)setState('ready');
    }catch{if(active)setState('failed');}})();
    return()=>{active=false;ctrl.abort()};
  },[open,attempt,ordinal]);
  if(!links.length)return null;
  return <details data-reviewed-written-s5={ordinal} className="mt-2 min-w-0 rounded border border-white/10 p-2" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary ref={summaryRef} aria-label={en?'Pledge '+ordinal+': Session 5 reviewed written evidence':'政見第 '+ordinal+' 項：第5會期已核書面證據'} className="min-h-11 cursor-pointer text-xs font-medium text-accent hover:text-white focus-visible:outline focus-visible:outline-accent">{en?'Session 5: reviewed written evidence':'第5會期：已核書面證據'}</summary>
    {open&&(state==='ready'?<div data-reviewed-written-s5-ready className="mt-2 space-y-2">{links.map(e=><WrittenCard key={e.id} item={e} en={en}/>)}</div>:state==='failed'?<div role="alert" data-reviewed-written-s5-failed className="text-xs text-rose-300">{en?'Source verification failed; evidence hidden.':'來源核驗失敗，未顯示書面證據。'} <button type="button" className="min-h-11 underline text-accent focus-visible:outline focus-visible:outline-accent" onClick={()=>{summaryRef.current?.focus();setAttempt(v=>v+1)}}>{en?'Retry':'重試'}</button></div>:<p role="status" className="text-xs">{en?'Verifying source…':'核驗來源中…'}</p>)}
  </details>;
}