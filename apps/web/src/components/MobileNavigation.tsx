import { useCallback, useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useI18n } from '../i18n';
import {
  dataGuidancePath,
  electionsPath,
  homePath,
  partiesPath,
  peoplePath,
  propertyDisclosuresPath,
} from '../routes/routePaths';
import { openGlobalChatEvent } from './GlobalChatWidget';
import { GlobalSearch } from './GlobalSearch';

const assetDisclosuresPath = import.meta.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES === 'true'
  ? propertyDisclosuresPath()
  : null;

export type MobilePanel = 'explore' | 'search' | 'more' | null;

type MobileNavigationProps = {
  panel: MobilePanel;
  setPanel: (panel: MobilePanel) => void;
  onOpenVotingRegion: () => void;
};

const navIconPaths = {
  compass: 'M8 1H16V3H20V6H22V18H20V21H16V23H8V21H4V18H2V6H4V3H8Z M16 7L14 14L7 17L10 10Z',
  person: 'M9 3H15V5H17V11H15V13H9V11H7V5H9Z M7 15H17V17H20V22H4V17H7Z',
  ballot: 'M3 11H21V21H3Z M7 11V7H10V3H17V7H15V11 M8 15H16',
  party: 'M5 22V3 M5 4H19V6H16V9H19V11H5',
  assets: 'M4 5H20V20H4Z M4 9H21V16H15V9 M17 12H18',
} as const;
function NavIcon({ name }: { name: keyof typeof navIconPaths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5"><path d={navIconPaths[name]} /></svg>;
}

const exploreItems = [
  { labelKey: 'nav.people', icon: 'person', to: peoplePath() },
  { labelKey: 'nav.elections', icon: 'ballot', to: electionsPath() },
  { labelKey: 'nav.parties', icon: 'party', to: partiesPath() },
] as const;

const moreItems = [
  { labelKey: 'nav.dataGuidance', to: dataGuidancePath() },
] as const;

export function MobileNavigation({ panel, setPanel, onOpenVotingRegion }: MobileNavigationProps) {
  const { pathname } = useLocation();
  const { t, language } = useI18n();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const restoreFocusRef = useRef(false);
  const dismissPanel = useCallback(() => {
    restoreFocusRef.current = true;
    setPanel(null);
  }, [setPanel]);
  const openPanel = (nextPanel: MobilePanel, trigger: HTMLButtonElement) => {
    restoreFocusRef.current = false;
    triggerRef.current = trigger;
    setPanel(nextPanel);
  };
  const exploreActive = pathname.startsWith('/people')
    || pathname.startsWith('/elections')
    || pathname.startsWith('/parties')
    || pathname.startsWith('/regions')
    || pathname === assetDisclosuresPath || ['/pledges','/legislative-work','/justice'].includes(pathname);

  useEffect(() => {
    if (!panel && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      const trigger = triggerRef.current;
      if (trigger?.isConnected && trigger.getClientRects().length > 0) trigger.focus({ preventScroll: true });
    }
    if (!panel) return undefined;
    const mobileViewport = window.matchMedia('(max-width: 767px)');
    const previousOverflow = document.body.style.overflow;
    if (mobileViewport.matches) document.body.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismissPanel();
    };
    const handleViewportChange = (event: MediaQueryListEvent) => {
      if (!event.matches) setPanel(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    mobileViewport.addEventListener('change', handleViewportChange);
    if (panel !== 'search') closeButtonRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      mobileViewport.removeEventListener('change', handleViewportChange);
    };
  }, [panel, setPanel, dismissPanel]);

  const itemClass = (active: boolean) => [
    'flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 text-center transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/40',
    active ? 'text-white' : 'text-slate-500',
  ].join(' ');

  const openChat = () => {
    setPanel(null);
    window.dispatchEvent(new Event(openGlobalChatEvent));
  };

  return (
    <>
      <nav
        data-mobile-bottom-nav
        aria-label={t('nav.mobileAria')}
        aria-hidden={panel!==null?true:undefined} ref={node=>{if(node)node.inert=panel!==null}}
        className="fixed inset-x-0 bottom-0 z-[65] flex border-t border-accent/35 bg-panel/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_rgba(0,0,0,0.38)] backdrop-blur md:hidden"
      >
        <NavLink to={homePath()} end className={({ isActive }) => itemClass(isActive)}>
          {({ isActive }) => (
            <>
              <span aria-hidden="true" className={isActive ? 'text-signal' : 'text-slate-500'}>⌂</span>
              <span className="truncate text-[10px] leading-tight">{language==='en'?'Home':'首頁'}</span>
            </>
          )}
        </NavLink>
        <button type="button" onClick={event => openPanel('explore', event.currentTarget)} aria-expanded={panel === 'explore'} className={itemClass(exploreActive || panel === 'explore')}>
          <span aria-hidden="true" className={exploreActive || panel === 'explore' ? 'text-signal' : 'text-slate-500'}><NavIcon name="compass" /></span>
          <span className="text-[10px] leading-tight">{t('nav.mobileExplore')}</span>
        </button>
        <button type="button" onClick={event => openPanel('search', event.currentTarget)} className={itemClass(panel === 'search')}>
          <span aria-hidden="true" className={panel === 'search' ? 'text-signal' : 'text-slate-500'}>⌕</span>
          <span className="text-[10px] leading-tight">{t('common.search')}</span>
        </button>
        <button type="button" onClick={openChat} className={itemClass(false)}>
          <span aria-hidden="true" className="text-slate-500">▤</span>
          <span className="text-[10px] leading-tight">{t('nav.mobileDiscussion')}</span>
        </button>
        <button type="button" onClick={event => openPanel('more', event.currentTarget)} className={itemClass(panel === 'more')}>
          <span aria-hidden="true" className={panel === 'more' ? 'text-signal' : 'text-slate-500'}>•••</span>
          <span className="text-[10px] leading-tight">{t('nav.mobileMore')}</span>
        </button>
      </nav>

      {panel ? (
        <div className="fixed inset-0 z-[80] md:hidden">
          <button
            type="button"
            aria-label={t('nav.mobileClose')}
            onClick={dismissPanel}
            className="absolute inset-0 bg-black/70"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-label={panel === 'search' ? t('common.search') : panel === 'explore' ? t('nav.mobileExploreTitle') : t('nav.mobileMoreTitle')}
            className={panel === 'search'
              ? 'absolute inset-0 flex flex-col bg-panel px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]'
              : 'pixel-corners absolute inset-x-0 bottom-0 max-h-[82dvh] overflow-y-auto border-2 border-accent/60 bg-panel px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-[0_-12px_36px_rgba(0,0,0,0.48)]'}
          >
            <header className="mb-4 flex items-center justify-between gap-3 border-b border-line/70 pb-3">
              <h2 className="font-display text-lg text-white">
                {panel === 'search' ? t('common.search') : panel === 'explore' ? t('nav.mobileExploreTitle') : t('nav.mobileMoreTitle')}
              </h2>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={dismissPanel}
                aria-label={t('nav.mobileClose')}
                className="grid h-11 w-11 place-items-center border border-line text-xl text-slate-300 focus:outline-none focus:ring-2 focus:ring-accent/40"
              >
                ×
              </button>
            </header>

            {panel === 'search' ? (
              <GlobalSearch id="mobile-global-search" autoFocus inlineResults onNavigate={() => setPanel(null)} />
            ) : panel === 'explore' ? (
              <nav className="grid gap-2" aria-label={t('nav.mobileExploreTitle')}>
                <NavLink to="/elections/explore" onClick={()=>setPanel(null)} className="pixel-corners flex min-h-12 items-center gap-3 border border-line bg-bg/45 px-4"><span className="text-accent"><NavIcon name="ballot"/></span>{language==='en'?'My election & area':'我的選舉／選區'}</NavLink>
                {assetDisclosuresPath && <NavLink to={assetDisclosuresPath} onClick={() => setPanel(null)} className="pixel-corners flex min-h-14 items-center gap-3 border border-accent/60 bg-accent/10 px-4 text-fg focus:outline-none focus:ring-2 focus:ring-accent/40">
                  <span className="text-accent"><NavIcon name="assets" /></span>{language === 'en' ? 'Asset disclosures' : '財產申報'}
                </NavLink>}
                {[{to:'/pledges',zh:'政見追蹤',en:'Pledges'},{to:'/legislative-work',zh:'公職工作紀錄',en:'Public office records'},{to:'/justice',zh:'司法紀錄',en:'Judicial records'}].map(item=><NavLink key={item.to} to={item.to} onClick={()=>setPanel(null)} className="rounded border border-line bg-bg/45 px-4 py-3 text-sm">{language==='en'?item.en:item.zh}</NavLink>)}
                {exploreItems.map((item) => (
                  <NavLink
                    key={item.labelKey}
                    to={item.to}
                    onClick={() => setPanel(null)}
                    className="pixel-corners flex min-h-14 items-center gap-3 border border-line/80 bg-bg/45 px-4 text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent/40"
                  >
                    <span className="text-accent"><NavIcon name={item.icon} /></span>
                    <span>{t(item.labelKey)}</span>
                  </NavLink>
                ))}
              </nav>
            ) : (
              <div>
                <nav className="grid gap-2" aria-label={t('nav.mobileMoreTitle')}>
                  <button
                    type="button"
                    onClick={() => {
                      setPanel(null);
                      onOpenVotingRegion();
                    }}
                    className="pixel-corners flex min-h-12 items-center border border-signal/55 bg-signal/8 px-4 text-left text-sm text-signal focus:outline-none focus:ring-2 focus:ring-signal/40"
                  >
                    {t('nav.mobileVotingRegion')}
                  </button>
                  <NavLink to="/elections/explore" onClick={()=>setPanel(null)} className="rounded border border-line px-4 py-3 text-sm">{language==='en'?'My area':'我的選區'}</NavLink>
                  {moreItems.map((item) => (
                    <NavLink
                      key={item.labelKey}
                      to={item.to}
                      onClick={() => setPanel(null)}
                      className="pixel-corners flex min-h-12 items-center border border-line/80 bg-bg/45 px-4 text-sm text-slate-200 focus:outline-none focus:ring-2 focus:ring-accent/40"
                    >
                      {t(item.labelKey)}
                    </NavLink>
                  ))}
                </nav>
              </div>
            )}
          </section>
        </div>
      ) : null}
    </>
  );
}
