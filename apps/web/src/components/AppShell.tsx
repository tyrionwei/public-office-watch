import { useState, type ComponentProps, type PropsWithChildren, type ReactNode } from 'react';
import { AppHeader } from './AppHeader';
import { useLocation } from 'react-router-dom';
import { DesktopVotingRegionInline } from './DesktopVotingRegionInline';
import { MobileNavigation, type MobilePanel } from './MobileNavigation';
import { MobileVotingRegion } from './MobileVotingRegion';
import { NextEventTicker } from './NextEventTicker';
import { useVotingRegion } from '../votingRegion';

type AppShellProps = PropsWithChildren<{
  headerRight?: ReactNode;
  feedbackPersonId?: string;
  archiveLanding?: boolean;
  ticker?: ComponentProps<typeof NextEventTicker>;
  tickerMobileHidden?: boolean;
  showDesktopVotingRegion?: boolean;
}>;

export function AppShell({ headerRight, feedbackPersonId, ticker, tickerMobileHidden = false, showDesktopVotingRegion = false, archiveLanding = false, children }: AppShellProps) {
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>(null);
  const {pathname}=useLocation();
  const { editorOpen: votingRegionEditorOpen, setEditorOpen: setVotingRegionEditorOpen, openPanel, panel } = useVotingRegion();
  const desktopVotingRegion = <DesktopVotingRegionInline onOpenEditor={() => setVotingRegionEditorOpen(true)} onOpenPollingPlace={() => openPanel('polling')} pollingPlaceOpen={votingRegionEditorOpen && panel === 'polling'} onOpenMyBallots={() => openPanel('ballots')} myBallotsOpen={votingRegionEditorOpen && panel === 'ballots'} />;

  return (
    <div className={archiveLanding ? "archive-shell archive-shell-landing min-h-screen text-fg" : "archive-shell min-h-screen bg-bg text-fg"}>
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute inset-0 [background:var(--theme-shell-gradient)]" />
        <div className="scanline-overlay absolute inset-0 opacity-50" />
      </div>

      <div aria-hidden={mobilePanel!==null?true:undefined} ref={node=>{if(node)node.inert=mobilePanel!==null}} className={archiveLanding ? "relative w-full pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0" : "relative w-full pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-4"}>
        <AppHeader rightSlot={headerRight} feedbackPersonId={feedbackPersonId} />

        {(/^\/elections\/explore\/?$/.test(pathname) || votingRegionEditorOpen) && <MobileVotingRegion
          editorOpen={votingRegionEditorOpen}
          onOpenEditor={() => setVotingRegionEditorOpen(true)}
          onCloseEditor={() => setVotingRegionEditorOpen(false)}
        />}

        {ticker ? (
          <div className={`mt-3 ${tickerMobileHidden ? 'hidden md:block' : ''}`}>
            <NextEventTicker
              {...ticker}
              rightSlot={desktopVotingRegion}
            />
          </div>
        ) : showDesktopVotingRegion ? (
          <div className="mt-3 hidden md:block">{desktopVotingRegion}</div>
        ) : null}

        <main className={archiveLanding ? "" : "archive-inner-main mx-auto mt-3 px-3 sm:px-5"}>{children}</main>
      </div>
      <MobileNavigation
        panel={mobilePanel}
        setPanel={setMobilePanel}
        onOpenVotingRegion={() => setVotingRegionEditorOpen(true)}
      />
    </div>
  );
}
