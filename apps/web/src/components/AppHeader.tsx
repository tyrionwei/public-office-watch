import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../i18n';
import { homePath, peoplePath, personPath, partiesPath, dataGuidancePath, supportPath } from '../routes/routePaths';
import { GlobalSearch } from './GlobalSearch';
import { LanguageToggle } from './LanguageToggle';
import { ThemeToggle } from './ThemeToggle';
import { archiveThemes, isArchiveThemeAvailable } from '../data/archiveThemes';
export function AppHeader({ rightSlot, feedbackPersonId }: {rightSlot?: ReactNode; feedbackPersonId?: string}){
 const {t,language}=useI18n(),en=language==='en';
 const close=(e:React.MouseEvent<HTMLAnchorElement>)=>e.currentTarget.closest('details')?.removeAttribute('open');
 return <header className="archive-header" data-archive-header>
 <Link className="archive-brand" to={homePath()} aria-label={t('nav.homeAria')}><div className="archive-brand-line"><b>POW<span>.</span></b><small>{en?'Public archive':'公共檔案室'}</small></div><span data-site-identity className="archive-site-identity">{t('brand.identity')}</span></Link>
 <div className="archive-header-search"><GlobalSearch id="global-search"/></div>
 <div className="archive-header-tools">
 <Link className="archive-icon" to={feedbackPersonId ? personPath(feedbackPersonId) + '#person-feedback' : peoplePath({feedback:'1'})} state={feedbackPersonId ? undefined : {openFeedbackPicker:true}} title={en?'Feedback':'回饋'} aria-label={en?'Feedback':'回饋'}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M3 4h18v13H9l-6 4V4zM7 8h10M7 12h7"/></svg></Link>
 <Link data-mobile-support className="archive-icon" to={supportPath()} title={t('nav.support')} aria-label={t('nav.support')}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M12 20S3 15 3 9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 6-9 11-9 11z"/></svg></Link>
 <details className="archive-menu"><summary aria-label={en?'Archive index':'主題索引'}><span aria-hidden="true">▤</span><span>{en?'Index':'主題索引'}</span></summary><nav aria-label={t('nav.mainAria')}>{archiveThemes.filter(t=>isArchiveThemeAvailable(t.id)).map(t=><Link key={t.id} to={t.path} onClick={close}>{en?t.en:t.zh}</Link>)}<Link to={peoplePath()} onClick={close}>{t('nav.people')}</Link><Link to={partiesPath()} onClick={close}>{t('nav.parties')}</Link><Link to="/elections/explore" onClick={close}>{en?'My area':'我的選區'}</Link><Link to={dataGuidancePath()} onClick={close}>{t('nav.dataGuidance')}</Link><div className="flex items-center gap-2 p-2"><LanguageToggle compact/><ThemeToggle compact/></div></nav></details></div>{rightSlot?<div className="archive-header-extra">{rightSlot}</div>:null}</header>
}
