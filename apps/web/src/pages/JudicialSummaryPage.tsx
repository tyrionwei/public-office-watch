import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArchiveDirectory, ArchivePerson } from '../components/ArchiveDirectory';
import { useI18n } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import type { PublicJudicialPersonRecordRef } from '../lib/publicDataProvider';
import type { PublicPersonProfile } from '../types/publicViews';
import { sensitivePublicClaims } from '../lib/sensitivePublicClaims';
import { legalRecordPresentation, legalCaseClassification } from '../lib/legalRecordPresentation';
import { LegalRecordSummary } from '../components/LegalRecordSummary';
import { JudicialEvidenceLinks } from '../components/JudicialEvidenceLinks';
import { type JudicialSummaryClaim, type JudicialSummaryPerson, type JudicialSummarySnapshot, type JudicialOutcome, validateJudicialSummarySnapshot, officialCourtUrl, publicPersonCity, judicialOutcome, outcomeKey, recordDate, recordSearch, sameJudicialRecords, sameJudicialJson } from '../lib/judicialSummaryDirectory';

const pageSize=24;
type Selection={person:JudicialSummaryPerson;snapshot:JudicialSummarySnapshot};
type Detail={status:'loading'|'ready'|'error';person:PublicPersonProfile|null;claims:PublicPersonProfile['public_claims']};
type Invalidated={personId:string;reason:'references-changed'|'profile-missing'|'content-or-identity-changed'};
type Directory={status:'loading'|'error'|'ready';snapshot:JudicialSummarySnapshot|null};
const emptyDetail:Detail={status:'loading',person:null,claims:[]};
const identityRefs=(records:JudicialSummaryClaim[])=>records.map(({claim_id,person_id,source_url})=>({claim_id,person_id,source_url}));
const canonicalRefs=(refs:PublicJudicialPersonRecordRef[])=>[...refs].sort((a,b)=>a.claim_id.localeCompare(b.claim_id));
const sameRefs=(a:PublicJudicialPersonRecordRef[],b:PublicJudicialPersonRecordRef[])=>sameJudicialJson(canonicalRefs(a),canonicalRefs(b));
const cityEn:Record<string,string>={'臺北市':'Taipei','新北市':'New Taipei','基隆市':'Keelung','桃園市':'Taoyuan','新竹市':'Hsinchu City','新竹縣':'Hsinchu County','苗栗縣':'Miaoli','臺中市':'Taichung','彰化縣':'Changhua','南投縣':'Nantou','雲林縣':'Yunlin','嘉義市':'Chiayi City','嘉義縣':'Chiayi County','臺南市':'Tainan','高雄市':'Kaohsiung','屏東縣':'Pingtung','宜蘭縣':'Yilan','花蓮縣':'Hualien','臺東縣':'Taitung','澎湖縣':'Penghu','金門縣':'Kinmen','連江縣':'Lienchiang'};
const filterValue=(v:string|null)=>JSON.stringify(v);
const summaryIdentity=(p:JudicialSummaryPerson)=>({person_id:p.person_id,name:p.person_name,party:p.party,district:p.district});
const profileIdentity=(p:PublicPersonProfile['person'])=>({person_id:p.person_id,name:p.name,party:p.party,district:p.district});
function verifiedClaims(person:PublicPersonProfile,refs:PublicJudicialPersonRecordRef[]){
  const byId=new Map(refs.map(r=>[r.claim_id,r]));
  return sensitivePublicClaims(person.public_claims.filter(c=>{const ref=byId.get(c.claim_id);return c.claim_type==='legal_case'&&c.person_id===person.person.person_id&&officialCourtUrl(c.source_url)&&c.review_score>=70&&(c.confidence_level==='A'||c.confidence_level==='B')&&ref?.person_id===c.person_id&&ref?.source_url===c.source_url;}));
}
function projectClaims(claims:PublicPersonProfile['public_claims']):JudicialSummaryClaim[]{
  return claims.map(c=>({claim_id:c.claim_id,person_id:c.person_id,claim_type:'legal_case',claim_value:c.claim_value,claim_json:c.claim_json,source_url:c.source_url!,review_score:c.review_score,confidence_level:c.confidence_level as 'A'|'B'}));
}
async function validProjection(snapshot:JudicialSummarySnapshot,stale:Invalidated|null){
  if(!stale)return true;
  // Refresh both independent authorities on every retry; do not pin a stale earlier result.
  if(!publicDataProvider.loadJudicialPersonRecords)return false;
  const refs=await publicDataProvider.loadJudicialPersonRecords(stale.personId);
  const p=snapshot.people.find(row=>row.person_id===stale.personId);
  if(!p)return refs.length===0;
  if(!sameRefs(identityRefs(p.records),refs))return false;
  const profiles=await publicDataProvider.loadPersonProfiles([stale.personId],true);
  const profile=profiles.find(x=>x.person.person_id===stale.personId);
  if(!profile)return false;
  const claims=projectClaims(verifiedClaims(profile,refs));
  return sameJudicialRecords(p.records,claims)&&sameJudicialJson(summaryIdentity(p),profileIdentity(profile.person));
}
export function JudicialSummaryPage({fallback}:{fallback:ReactNode}) {
  const {language,t}=useI18n(),en=language==='en';
  const [params]=useSearchParams();
  const [q,setQ]=useState(params.get('q')??''),[party,setParty]=useState(''),[city,setCity]=useState(''),[outcome,setOutcome]=useState(''),[sort,setSort]=useState<'count-desc'|'count-asc'|'latest'>('count-desc'),[page,setPage]=useState(1);
  const [directory,setDirectory]=useState<Directory>({status:'loading',snapshot:null}),[retry,setRetry]=useState(0),[legacy,setLegacy]=useState(false);
  const [selected,setSelected]=useState<Selection|null>(null),[detail,setDetail]=useState<Detail>(emptyDetail),[detailRetry,setDetailRetry]=useState(0);
  const invalidated=useRef<Invalidated|null>(null),snapshotRef=useRef<JudicialSummarySnapshot|null>(null),detailRef=useRef<HTMLElement>(null);
  useEffect(()=>()=>{snapshotRef.current=null;},[]);
  const clearSelection=()=>{setSelected(null);setDetail(emptyDetail);};
  const resetPage=()=>{setPage(1);clearSelection();};
  useEffect(()=>{const next=params.get('q')??'';setQ(next);setPage(1);setSelected(null);setDetail(emptyDetail);},[params]);
  useEffect(()=>{
    let active=true;
    snapshotRef.current=null;setDirectory({status:'loading',snapshot:null});
    void Promise.resolve().then(()=>publicDataProvider.loadJudicialPeopleSummary!()).then(async raw=>{
      if(!active)return;const snapshot=validateJudicialSummarySnapshot(raw);
      // Fail closed if the new snapshot disagrees with independently read current references/content.
      if(!await validProjection(snapshot,invalidated.current))throw Error('Judicial summary stale');
      if(!active)return;
      // Validate presentation before committing the snapshot; never render a partially classified directory.
      const parties=new Set<string>(),cities=new Set<string>(),outcomes=new Set<string>();
      for(const p of snapshot.people){parties.add(filterValue(p.party?.trim()||null));cities.add(filterValue(publicPersonCity(p)));for(const c of p.records)outcomes.add(outcomeKey(judicialOutcome(c)));}
      setParty(v=>v&&parties.has(v)?v:'');setCity(v=>v&&cities.has(v)?v:'');setOutcome(v=>v&&outcomes.has(v)?v:'');setPage(1);
      invalidated.current=null;snapshotRef.current=snapshot;setDirectory({status:'ready',snapshot});
    }).catch(()=>{if(active)setDirectory({status:'error',snapshot:null});});
    return()=>{active=false;};
  },[retry]);
  useEffect(()=>{
    if(!selected)return;let active=true;const person=selected.person;const sameSnapshot=()=>snapshotRef.current===selected.snapshot;setDetail(emptyDetail);
    const invalidate=(current:Invalidated)=>{
      // Selection lifetime controls details; snapshot lifetime controls invalidation.
      if(!sameSnapshot())return;snapshotRef.current=null;active=false;invalidated.current=current;
      // Clear entire snapshot immediately, including old counts/filter results.
      setDirectory({status:'loading',snapshot:null});setSelected(null);setDetail(emptyDetail);setPage(1);setRetry(n=>n+1);
    };
    const refsRead=Promise.resolve().then(()=>{if(!publicDataProvider.loadJudicialPersonRecords)throw Error('Judicial references unavailable');return publicDataProvider.loadJudicialPersonRecords(person.person_id);}).then(refs=>{
      if(!sameRefs(identityRefs(person.records),refs))invalidate({personId:person.person_id,reason:'references-changed'});
      return refs;
    });
    const profileRead=Promise.resolve().then(()=>publicDataProvider.loadPersonProfiles([person.person_id],true)).then(profiles=>{
      if(!sameSnapshot())return profiles;
      // A successful independent profile read can already prove stale attribution,
      // even while the separate references read has not completed or has failed.
      const latest=profiles.find(x=>x.person.person_id===person.person_id);
      if(!latest){invalidate({personId:person.person_id,reason:'profile-missing'});return profiles;}
      const current=projectClaims(verifiedClaims(latest,identityRefs(person.records)));
      if(!sameJudicialJson(summaryIdentity(person),profileIdentity(latest.person))||!sameJudicialRecords(person.records,current)){
        invalidate({personId:person.person_id,reason:'content-or-identity-changed'});
      }
      return profiles;
    });
    void Promise.allSettled([refsRead,profileRead]).then(([r,p])=>{
      if(!active||!sameSnapshot())return;
      if(r.status!=='fulfilled'||p.status!=='fulfilled'){setDetail({status:'error',person:null,claims:[]});return;}
      const latest=p.value.find(x=>x.person.person_id===person.person_id);
      if(!latest){invalidate({personId:person.person_id,reason:'profile-missing'});return;}
      const claims=verifiedClaims(latest,r.value),current=projectClaims(claims);
      if(!sameJudicialRecords(person.records,current)||!sameJudicialJson(summaryIdentity(person),profileIdentity(latest.person))){invalidate({personId:person.person_id,reason:'content-or-identity-changed'});return;}
      setDetail({status:'ready',person:latest,claims});
    });
    return()=>{active=false;};
  },[selected,detailRetry]);
  useEffect(()=>{if(selected&&detail.status!=='loading')detailRef.current?.scrollIntoView({block:'nearest',behavior:'instant'});},[selected,detail.status]);

  const all=useMemo(()=>directory.snapshot?.people.map(p=>({p,city:publicPersonCity(p),records:p.records.map(c=>({c,outcome:judicialOutcome(c)})),latest:p.records.map(recordDate).filter((v):v is string=>!!v).sort().reverse()[0]??null}))??[],[directory.snapshot]);
  const options=useMemo(()=>{
    const parties=new Map<string,string|null>(),cities=new Map<string,string|null>(),outcomes=new Map<string,JudicialOutcome>();
    for(const row of all){const p=row.p.party?.trim()||null;parties.set(filterValue(p),p);cities.set(filterValue(row.city),row.city);for(const {outcome:o} of row.records)outcomes.set(outcomeKey(o),o);}
    return {parties:[...parties].sort((a,b)=>(a[1]??'').localeCompare(b[1]??'','zh-Hant')),cities:[...cities].sort((a,b)=>(a[1]??'').localeCompare(b[1]??'','zh-Hant')),outcomes:[...outcomes].sort(([a],[b])=>a.localeCompare(b))};
  },[all]);
  const label=(o:JudicialOutcome)=>{
    const status=t(`person.legal.status.${o.status}`);
    const result=o.result==='notApplicable'?(en?'No substantive criminal verdict in this record':'本筆不作刑事有罪／無罪判定'):t(`person.legal.result.${o.result}`);
    return status+' · '+result+(o.scoped?(en?' · confirmed guilty component (not whole case)':' · 有已確定有罪分項（非全案）'):'');
  };
  const query=Array.from(q.trim()).slice(0,120).join('');
  const rows=all.filter(row=>(!party||party===filterValue(row.p.party?.trim()||null))&&(!city||city===filterValue(row.city)))
    .map(row=>({...row,matches:row.records.filter(({c,outcome:o})=>recordSearch(row.p,c,query)&&(!outcome||outcomeKey(o)===outcome))}))
    .filter(row=>row.matches.length>0).sort((a,b)=>{
      const date=(b.latest??'').localeCompare(a.latest??'');
      const delta=sort==='count-desc'?b.p.record_count-a.p.record_count:sort==='count-asc'?a.p.record_count-b.p.record_count:date;
      return delta||date||a.p.person_id.localeCompare(b.p.person_id);
    });
  const max=Math.max(1,Math.ceil(rows.length/pageSize)),currentPage=Math.min(page,max);
  const shown=rows.slice((currentPage-1)*pageSize,currentPage*pageSize);
  const totalMatching=rows.reduce((n,r)=>n+r.matches.length,0);
  const ready=directory.status==='ready',unknown=en?'Not listed / unclear':'未收錄／未能確認';
  if(legacy)return <>{fallback}</>;
  return <ArchiveDirectory number="05" theme="justice" title={en?'Judicial records':'司法紀錄'} description={en?'Browse reviewed public court records by person. A record does not establish guilt.':'依人物查看經公開審核的法院紀錄。收錄紀錄不等於有罪。'}>
    <div className="archive-panel space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        <label className="grid gap-1 text-sm md:col-span-2">{en?'Search name or case number':'搜尋姓名／案號'}<input className="archive-search-field w-full" type="search" value={q} maxLength={120} onChange={e=>{setQ(e.target.value);resetPage();}} placeholder={en?'Name or case number':'姓名／案號'} /></label>
        <label className="grid gap-1 text-sm">{en?'Public profile party':'人物公開資料黨籍'}<select data-judicial-filter="party" className="archive-search-field w-full" value={party} disabled={!ready} onChange={e=>{setParty(e.target.value);resetPage();}}><option value="">{en?'All parties':'全部黨籍'}</option>{options.parties.map(([key,value])=><option key={key} value={key}>{value??unknown}</option>)}</select></label>
        <label className="grid gap-1 text-sm">{en?'Public profile county/city':'人物公開資料縣市'}<select data-judicial-filter="city" className="archive-search-field w-full" value={city} disabled={!ready} onChange={e=>{setCity(e.target.value);resetPage();}}><option value="">{en?'All counties/cities':'全部縣市'}</option>{options.cities.map(([key,value])=><option key={key} value={key}>{value?(en?cityEn[value]??value:value):unknown}</option>)}</select></label>
        <label className="grid gap-1 text-sm md:col-span-2">{en?'Record result / status':'裁判結果／狀態'}<select data-judicial-filter="outcome" className="archive-search-field w-full" value={outcome} disabled={!ready} onChange={e=>{setOutcome(e.target.value);resetPage();}}><option value="">{en?'All results / statuses':'全部結果／狀態'}</option>{options.outcomes.map(([key,o])=><option key={key} value={key}>{label(o)}</option>)}</select></label>
        <label className="grid gap-1 text-sm">{en?'Sort by':'排序'}<select data-judicial-sort className="archive-search-field w-full" value={sort} onChange={e=>{const v=e.target.value;if(v==='count-desc'||v==='count-asc'||v==='latest'){setSort(v);resetPage();}}}><option value="count-desc">{en?'Record count: high to low':'司法紀錄筆數：多到少'}</option><option value="count-asc">{en?'Record count: low to high':'司法紀錄筆數：少到多'}</option><option value="latest">{en?'Latest judgment date':'最近裁判日期'}</option></select></label>
        <button type="button" className="archive-action self-end" onClick={()=>{setQ('');setParty('');setCity('');setOutcome('');setSort('count-desc');resetPage();}}>{en?'Clear filters':'清除篩選'}</button>
      </div>
      <p className="text-xs text-slate-400">{en?'Counts are collected court-record entries, not deduplicated cases or convictions. One case can have multiple records. Party and county/city are from the current public profile, not at the time of a case or the court location.':'筆數為本站收錄的法院紀錄，並非去重案件數或有罪數；同案可能有多筆裁判。黨籍與縣市為目前人物公開資料，非案發時點或法院所在地。'}</p>
      <p className="text-xs text-slate-400">{en?'The default order is total recorded entries, not seriousness. An unverified or non-final result is never treated as a final conviction.':'預設依收錄總筆數排序，不代表嚴重程度。未定讞或結果未確認不當作確定有罪。'}</p>
    </div>
    <section className="archive-panel mt-3" aria-label={en?'People with public court records':'收錄司法紀錄的人物'}>
      <p role="status" data-judicial-summary-status>{directory.status==='loading'?(en?'Loading verified directory…':'載入已核公開司法索引…'):directory.status==='error'?(en?'Verified summary unavailable; no unverified results are shown.':'司法摘要索引暫時無法取得；未顯示未核結果。'):(en?rows.length+' people · '+totalMatching+' matching court records': '共 '+rows.length+' 人 · '+totalMatching+' 筆符合條件的法院紀錄')}</p>
      {directory.status==='error'&&<div className="flex flex-wrap gap-2 mt-3"><button className="archive-action" onClick={()=>setRetry(n=>n+1)}>{en?'Retry directory':'重試司法索引'}</button>{!invalidated.current&&<button className="archive-action" onClick={()=>setLegacy(true)}>{en?'Use previous directory (without filters/results)':'使用原有索引（不含新篩選與結果摘要）'}</button>}</div>}
      {ready&&shown.length===0&&<p className="my-3 text-sm">{en?'No matching publicly listed court records on this site.':'本站未收錄符合條件的可公開法院紀錄。'}</p>}
      {ready&&shown.map(row=>{
        const groups=new Map<string,{outcome:JudicialOutcome;count:number}>();
        for(const {outcome:o} of row.records){const key=outcomeKey(o);groups.set(key,{outcome:o,count:(groups.get(key)?.count??0)+1});}
        const p=row.p,partyLabel=p.party?.trim()||unknown,cityLabel=row.city?(en?cityEn[row.city]??row.city:row.city):unknown;
        return <article data-judicial-person={p.person_id} key={p.person_id} className="grid gap-3 border-t border-line py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start">
          <ArchivePerson personId={p.person_id} name={p.person_name} meta={[partyLabel,cityLabel,row.latest?(en?'Latest judgment: ':'最近裁判：')+row.latest:''].filter(Boolean).join(' · ')} />
          <div className="min-w-0 space-y-2">
            <p className="text-lg font-semibold tabular-nums" data-judicial-record-count={p.record_count}>{en?p.record_count+' judicial record entries':'司法紀錄 '+p.record_count+' 筆'}</p>
            {row.matches.length!==p.record_count&&<p className="text-xs text-slate-400" data-judicial-matched-count={row.matches.length}>{en?row.matches.length+' match current filters':'本次符合 '+row.matches.length+' 筆'}</p>}
            <p className="text-xs text-slate-400">{en?'Results of all recorded entries':'全部收錄紀錄結果分項'}</p>
            <ul className="flex flex-wrap gap-2 text-xs" aria-label={en?'Results of all recorded entries':'全部收錄紀錄結果分項'}>{[...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,g])=><li key={key} data-judicial-outcome={key} className="border border-line rounded px-2 py-1 break-words">{label(g.outcome)}：<b>{g.count}</b></li>)}</ul>
          </div>
          <button type="button" className="archive-action sm:self-center" onClick={()=>{if(!directory.snapshot||snapshotRef.current!==directory.snapshot)return;setSelected({person:p,snapshot:directory.snapshot});setDetail(emptyDetail);setDetailRetry(n=>n+1);}}>{en?'View court records':'查看司法紀錄'} →</button>
        </article>;
      })}
      {ready&&rows.length>pageSize&&<nav className="flex justify-center items-center gap-3 mt-3" aria-label={en?'Pages':'頁次'}><button className="archive-action" disabled={currentPage<=1} onClick={()=>{setPage(currentPage-1);clearSelection();}}>{en?'Previous':'上一頁'}</button><span>{currentPage} / {max}</span><button className="archive-action" disabled={currentPage>=max} onClick={()=>{setPage(currentPage+1);clearSelection();}}>{en?'Next':'下一頁'}</button></nav>}
    </section>
    {selected&&<section ref={detailRef} className="archive-panel my-3" aria-label={en?'Judicial records search result':'人物司法紀錄查詢結果'}>
      {detail.status==='loading'&&<p role="status">{en?'Loading reviewed records…':'載入已核公開紀錄…'}</p>}
      {detail.status==='error'&&<p role="alert">{en?'Could not load the public records.':'公開紀錄載入失敗。'} <button className="archive-action" onClick={()=>setDetailRetry(n=>n+1)}>{en?'Retry records':'重試紀錄'}</button></p>}
      {detail.status==='ready'&&detail.person&&<><ArchivePerson personId={detail.person.person.person_id} name={detail.person.person.name} meta={en?'Reviewed public court records':'已核公開法院紀錄'} /><Link className="text-accent underline" to={'/people/'+detail.person.person.person_id}>{en?'Full profile':'完整人物頁'}</Link>
        {detail.claims.map(claim=>{const p=legalRecordPresentation(claim.claim_value,claim.claim_json,{claimId:claim.claim_id,personId:claim.person_id,sourceUrl:claim.source_url});const classification=legalCaseClassification(claim.claim_json,p),caseNumber=typeof claim.claim_json.caseNumber==='string'?claim.claim_json.caseNumber.trim().slice(0,120):'',status=t(`person.legal.status.${classification.status}`);return <details key={claim.claim_id} data-judicial-claim={claim.claim_id} className="border-t border-line p-3"><summary className="cursor-pointer break-words">{[caseNumber||(en?'Court record':'法院紀錄'),p.judgmentDate||(en?'Judgment date not listed':'裁判日期未收錄'),status].join(' · ')}</summary><LegalRecordSummary legal={p} classification={classification} documentStatus={status}/>{p.requiresMixed&&!p.scopedHistoricalResult?null:<JudicialEvidenceLinks claimJson={claim.claim_json} primary={claim.source_url} english={en}/>}<a className="underline text-accent" href={claim.source_url!} rel="noreferrer" target="_blank">{en?'Court source':'法院原始來源'} ↗</a></details>})}</>}
    </section>}
  </ArchiveDirectory>;
}
