import fullVideos from '../data/archive-plenary-videos.json';
const byDate=new Map(fullVideos.map(v=>[v.session+'|'+v.meeting+'|'+v.date,v]));
export function PlenaryFullVideoLinks({session,meeting,dates,english,uncertain=false}:{session:string|number|null;meeting:number|null|undefined;dates:string[];english:boolean;uncertain?:boolean}){
 if(!session||!meeting)return null;
 const items=[...new Set(dates)].flatMap(d=>{const v=byDate.get(session+'|'+meeting+'|'+d);return v?[v]:[]}).sort((a,b)=>a.day-b.day);
 if(!items.length)return null;
 return <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs" data-plenary-full-videos>{uncertain?<span className="text-slate-400">{english?'Possible sitting dates (vote day unverified)':'同次院會可能日期（表決日未核）'}：</span>:null}{items.map(v=><a key={v.date} href={v.url} className="text-accent underline underline-offset-2 break-words" target="_blank" rel="noreferrer noopener">{v.date}{v.days>1?(english?' · Day '+v.day:' · 第 '+v.day+' 日'):''} {english?'Full recording':'全程錄影'} ↗</a>)}</div>
}