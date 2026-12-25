import { judicialPublicEvidenceLinks } from '../lib/legalRecordPresentation';
export function JudicialEvidenceLinks({claimJson,primary,english}:{claimJson:unknown;primary?:string|null;english:boolean}){
 const links=judicialPublicEvidenceLinks(claimJson,primary);
 const court=links.filter(e=>e.role==='court'),procedural=links.filter(e=>e.role!=='court');
 if(!links.length)return null;
 return <div className="mt-2 text-xs text-slate-300" data-judicial-evidence>
 {court.length>0?<><p>{english?'Related official court sources':'相關官方司法來源'}</p><ul className="space-y-1 mt-1">{court.map(e=><li key={e.url}><a className="text-accent underline break-words" href={e.url} target="_blank" rel="noreferrer">{e.name} ↗</a></li>)}</ul></>:null}
 {procedural.length>0?<div className="mt-2" data-judicial-procedure><p>{english?'Official procedural sources (not court findings)':'官方程序佐證（非裁判結果）'}</p><ul className="space-y-1 mt-1">{procedural.map(e=><li key={e.url}><a className="text-accent underline break-words" href={e.url} target="_blank" rel="noreferrer">{e.role==='appeal_notice'?(english?'Appeal notice':'上訴公告'):(english?'Finality notice':'確定公告')} · {e.name} ↗</a></li>)}</ul></div>:null}
 </div>
}
