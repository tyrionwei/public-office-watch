import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { useI18n } from '../i18n';
import { archiveOutlinePaths, archiveThemes, isArchiveThemeAvailable } from '../data/archiveThemes';
export function ArchiveHomePage(){
 const {language}=useI18n(), en=language==='en',location=useLocation();
 const [paused,setPaused]=useState(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches),[active,setActive]=useState(0),[hover,setHover]=useState(-1);
 const deck=useRef<HTMLDivElement>(null);const sceneWrap=useRef<HTMLDivElement>(null);const themes=archiveThemes.filter(t=>isArchiveThemeAvailable(t.id));
 useEffect(()=>{const el=deck.current;if(!el)return;const handle=()=>setActive(Math.max(0,Math.min(themes.length-1,Math.round(el.scrollLeft/Math.max(1,el.clientWidth)))));el.addEventListener('scroll',handle,{passive:true});return()=>el.removeEventListener('scroll',handle)},[themes.length]);
 // Label positions follow the artwork but are clamped to the visible scene crop.
 useLayoutEffect(()=>{
  const stage=sceneWrap.current;if(!stage)return;
  const fit=()=>{
   const bounds=stage.getBoundingClientRect();if(!bounds.width||!bounds.height)return;
   const margin=14;
   for(const label of stage.querySelectorAll<HTMLElement>('.archive-hotspot>span')){
    const anchor=label.parentElement!;const rect=anchor.getBoundingClientRect();
    const left=rect.left+rect.width*parseFloat(anchor.style.getPropertyValue('--lx'))/100-label.offsetWidth/2;
    const top=rect.top+rect.height*parseFloat(anchor.style.getPropertyValue('--ly'))/100-label.offsetHeight/2;
    const shift=(start:number,size:number,min:number,max:number)=>Math.max(min+margin,Math.min(start,max-margin-size))-start;
    label.style.setProperty('--tag-dx',`${shift(left,label.offsetWidth,bounds.left,bounds.right)}px`);
    label.style.setProperty('--tag-dy',`${shift(top,label.offsetHeight,bounds.top,bounds.bottom)}px`);
   }
  };
  let active=true;const observer=new ResizeObserver(fit);observer.observe(stage);
  for(const label of stage.querySelectorAll<HTMLElement>('.archive-hotspot>span'))observer.observe(label);
  void document.fonts.ready.then(()=>{if(active)fit()});fit();
  return()=>{active=false;observer.disconnect()};
 },[language,themes.length]);
 if(new URLSearchParams(location.search).has('region')||new URLSearchParams(location.search).has('homeContent'))return <Navigate to={{pathname:'/elections/explore',search:location.search,hash:location.hash}} replace/>;
 const slideTo=(i:number)=>{const el=deck.current;if(!el)return;const next=Math.max(0,Math.min(themes.length-1,i));setActive(next);el.scrollTo({left:next*el.clientWidth,behavior:paused?'auto':'smooth'})};
 return <AppShell archiveLanding><section className={'archive-landing'+(paused?' archive-motion-off':'')} aria-label={en?'Public archive':'深夜檔案室'}>
 <div className="archive-home-intro"><p>PUBLIC OFFICE WATCH</p><h1>{en?'Midnight archives':'深夜檔案室'}</h1><p>{en?'Follow the public records to the answers.':'沿著公開紀錄，追到答案。'}</p></div>
 <button className="archive-motion" type="button" aria-pressed={paused} onClick={()=>setPaused(v=>!v)}>{paused?(en?'Resume motion':'播放動態'):(en?'Pause motion':'暫停動態')}</button>
 <div ref={sceneWrap} className="archive-scene-wrap"><div className="archive-scene"><div className="archive-rain" aria-hidden="true"/><img className="archive-projection" src="/assets/archive/projection.svg" alt="" aria-hidden="true"/>
 <svg className="archive-outlines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{archiveOutlinePaths.map((d,i)=><path key={i} d={d} className={hover===i?'archive-outline-active':''} opacity={i===0?0:1}/>)}</svg>
 {themes.map(t=>{const i=archiveThemes.indexOf(t);return <Link key={t.id} to={t.path} aria-label={en?t.en:t.zh} className="archive-hotspot" style={{'--x':t.x+'%','--y':t.y+'%','--w':t.w+'%','--h':t.h+'%','--lx':t.lx,'--ly':t.ly} as CSSProperties} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(-1)} onFocus={()=>setHover(i)} onBlur={()=>setHover(-1)}><span><small>{String(i+1).padStart(2,'0')}</small>{en?t.en:t.zh}</span></Link>})}</div></div>
 <div className="archive-mobile-scenes"><div ref={deck} className="archive-carousel" role="region" aria-label={en?'Archive themes':'主題卡片'} tabIndex={0} onKeyDown={e=>{if(e.target===e.currentTarget&&(e.key==='ArrowRight'||e.key==='ArrowLeft')){e.preventDefault();slideTo(active+(e.key==='ArrowRight'?1:-1))}}}>
 {themes.map((t,i)=><article className="archive-slide" key={t.id} style={{backgroundPosition:t.px+' '+t.py}}>{t.id==='elections'&&<img className="archive-mobile-projection" src="/assets/archive/map-mobile.svg" alt="" aria-hidden="true"/>}<div className="archive-slide-content"><p>0{i+1} / 0{themes.length}</p><h2>{en?t.en:t.zh}</h2><p>{en?t.descriptionEn:t.description}</p><Link to={t.path}>{en?'Open archive':'進入'+t.zh}</Link></div></article>)}</div>
 <div className="archive-slide-nav"><button type="button" aria-label={en?'Previous theme':'上一主題'} onClick={()=>slideTo(active-1)} disabled={active===0}>‹</button>{themes.map((t,i)=><button type="button" key={t.id} className={'archive-dot '+(i===active?'active':'')} aria-label={(en?'Show ':'切換到 ')+(en?t.en:t.zh)} aria-current={i===active?'true':undefined} onClick={()=>slideTo(i)}/>)}<button type="button" aria-label={en?'Next theme':'下一主題'} onClick={()=>slideTo(active+1)} disabled={active===themes.length-1}>›</button><span className="sr-only" aria-live="polite">{active+1} / {themes.length}</span></div></div>
 </section></AppShell>
}
