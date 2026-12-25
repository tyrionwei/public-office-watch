import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { canonicalRaceId } from '../data/raceAliases.mjs';
import { AppShell } from '../components/AppShell';
import { LegislativeByElectionNotice } from '../components/LegislativeByElectionNotice';
import { LocalOfficeSummaryPanel } from '../components/LocalOfficeSummaryPanel';
import { SectionPanel } from '../components/SectionPanel';
import { translateRaceStatus } from '../data/electionI18n';
import { getRegionHighlightBackground, getRegionHighlightImageSources } from '../data/regionHighlights';
import { compareUpcomingRacesForDisplay } from '../data/upcomingRaceSort';
import { useI18n } from '../i18n';
import { getCountyRegionLabel, isCurrentCountyRegion, isHistoricalCountyRegion } from '../lib/countyRegions';
import { isDatedVoting, isPollingClosedPendingResults } from '../lib/electionTiming';
import { publicDataProvider } from '../lib/publicData';
import { electionsPath, peoplePath, racePath, regionPath } from '../routes/routePaths';
import { useSelectedRegion } from '../selectedRegion';

function getRegionHighlightKey(level: string) {
  if (level === 'county_city') return 'regionPage.countyHighlight' as const;
  if (level === 'district') return 'regionPage.districtHighlight' as const;
  return 'regionPage.countryHighlight' as const;
}

export function RegionPage() {
  const { t, language } = useI18n();
  const { setSelectedRegionId } = useSelectedRegion();
  const { regionId } = useParams();
  const safeRegionId = regionId ?? '';
  const regionNode = publicDataProvider.getStageRegion(safeRegionId);
  const regionSummary = publicDataProvider.getRegionSummary(safeRegionId);
  const regionCard = publicDataProvider.getRegionCardByStageRegionId(safeRegionId);
  const childRegions = regionNode ? publicDataProvider.getChildStageRegions(regionNode.id) : [];
  const [relatedRaces, setRelatedRaces] = useState(() => publicDataProvider.getRelatedRacesByRegionId(safeRegionId));
  const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'notFound'>(() => (
    regionNode && regionSummary ? 'loaded' : 'loading'
  ));
  const now = new Date();
  // During rollout the snapshot can still contain the reviewed empty alias rows.
  const visibleRaces = relatedRaces.filter(race => canonicalRaceId(race.id) === race.id);
  const nextCountyRaces = visibleRaces.filter(race => isDatedVoting(race.status, race.date, now)
    && !['legislator', 'legislative_district'].includes(race.raceType))
    .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
  const nextCountyRace = nextCountyRaces[0];
  const sortedRelatedRaces = visibleRaces.slice().sort(compareUpcomingRacesForDisplay);
  const highlight = getRegionHighlightBackground(
    regionNode?.id,
    regionNode?.publicRegionId,
    regionNode?.stageLabel,
  );
  const publicRegionId = regionNode?.publicRegionId ?? safeRegionId;
  const highlightImage = highlight ? getRegionHighlightImageSources(highlight.image) : null;

  useEffect(() => {
    if (regionNode && isCurrentCountyRegion(regionNode)) setSelectedRegionId(regionNode.id);
  }, [regionNode, setSelectedRegionId]);

  useEffect(() => {
    let active = true;
    setLoadStatus(regionNode && regionSummary ? 'loaded' : 'loading');
    setRelatedRaces(publicDataProvider.getRelatedRacesByRegionId(safeRegionId));

    void publicDataProvider.loadRelatedRacesByRegionId(safeRegionId)
      .then((races) => {
        if (active) {
          setRelatedRaces(races);
          setLoadStatus(
            publicDataProvider.getStageRegion(safeRegionId)
            && publicDataProvider.getRegionSummary(safeRegionId)
              ? 'loaded'
              : 'notFound',
          );
        }
      })
      .catch(() => {
        if (active) setLoadStatus('notFound');
      });

    return () => {
      active = false;
    };
  }, [regionNode, regionSummary, safeRegionId]);

  return (
    <AppShell>
      {regionNode && regionSummary && loadStatus === 'loaded' ? (
        <div className="space-y-5">
          <header
            className={`archive-region-hero pixel-corners relative min-h-[330px] overflow-hidden border border-line/80 bg-panel ${highlightImage ? 'theme-dark-surface' : ''}`}
          >
            {highlightImage ? (
              <>
                <img
                  src={highlightImage.src}
                  srcSet={highlightImage.srcSet}
                  sizes="(min-width: 1536px) 1440px, 100vw"
                  alt=""
                  aria-hidden="true"
                  {...({ fetchpriority: 'high' } as const)}
                  loading="eager"
                  decoding="async"
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                  style={{ objectPosition: highlight?.focalPoint ?? 'center' }}
                />
                <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(5,10,22,0.96)_0%,rgba(5,10,22,0.78)_42%,rgba(5,10,22,0.2)_78%)]" />
              </>
            ) : null}
            <div className="archive-region-intro relative flex max-w-3xl flex-col justify-between p-5 sm:p-7">
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <Link to="/elections/explore" className="text-accent hover:text-white">{t('regionPage.guide')}</Link>
                <span aria-hidden="true">/</span>
                <span>{getCountyRegionLabel(regionNode, language)}</span>
              </div>

              <div className="py-5">
                <p className="text-xs uppercase tracking-[0.22em] text-accent">{t(getRegionHighlightKey(regionNode.level))}</p>
                <h1 className="mt-3 font-display text-4xl text-white sm:text-5xl">{getCountyRegionLabel(regionNode, language)}</h1>
                {isHistoricalCountyRegion(regionNode) ? (
                  <p className="mt-3 text-sm text-signal">
                    {language === 'en'
                      ? 'This page preserves the former administrative area. Current county navigation uses the present-day areas.'
                      : '本頁保留當年的行政區範圍與選舉紀錄；現行縣市導覽另依今日行政區呈現。'}
                  </p>
                ) : null}
                <p className="mt-3 max-w-xl text-sm leading-7 text-slate-300">
                  {highlight?.feature ?? regionCard?.tone ?? regionSummary.sourceNote}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="border-l-2 border-signal bg-bg/60 px-3 py-2">
                  <p className="text-[11px] text-slate-500">{t('regionPage.nearestElection')}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-white">{nextCountyRace?.title ?? t('homeSpotlight.noElection')}</p>
                </div>
                <div className="border-l-2 border-accent bg-bg/60 px-3 py-2">
                  <p className="text-[11px] text-slate-500">{t('regionPage.voteDate')}</p>
                  <p className="mt-1 font-display text-sm text-accent">{nextCountyRace?.date ?? '—'}</p>
                </div>
                <div className="border-l-2 border-accent/45 bg-bg/60 px-3 py-2">
                  <p className="text-[11px] text-slate-500">{t('regionPage.publicRaces')}</p>
                  <p className="mt-1 font-display text-sm text-white">{t('regionPage.raceCount', { count: nextCountyRaces.length })}</p>
                </div>
              </div>
            </div>
          </header>

          <div className={'grid items-start gap-5' + (isHistoricalCountyRegion(regionNode) ? '' : ' xl:grid-cols-[minmax(0,1.2fr)_minmax(420px,0.8fr)]')}>
            <section className="space-y-5" aria-label={t('regionPage.relatedElections')}>
              <LegislativeByElectionNotice regionId={regionNode.id} regionLabel={getCountyRegionLabel(regionNode, language)} now={now} />
              <SectionPanel
                title={t('regionPage.relatedElections')}
                eyebrow={t('regionPage.electionsEyebrow')}
                action={<Link to={electionsPath()} className="text-xs text-accent hover:text-white">{t('regionPage.viewAllElections')}</Link>}
              >
                {visibleRaces.length > 0 ? (
                  <div className="divide-y divide-line/60 border-y border-line/60">
                    {sortedRelatedRaces.map((race) => (
                      <Link
                        key={race.id}
                        to={racePath(race.id)}
                        className="grid gap-3 px-2 py-4 transition hover:bg-accent/5 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/35 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            <span>{race.region}</span>
                            <span aria-hidden="true">/</span>
                            <span>{race.date}</span>
                          </div>
                          <h2 className="mt-2 font-display text-lg text-white">{race.title}</h2>
                          <p className="mt-1 text-xs text-slate-400">{isPollingClosedPendingResults(race.status, race.date, now) ? t('elections.pollingClosed') : translateRaceStatus(race.status, t)}</p>
                        </div>
                        <span className="font-display text-xs text-accent">{t('regionPage.viewCandidates')}</span>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="border-y border-line/60 py-6 text-sm text-slate-400">
                    <p>{t('regionPage.noRecentElections')}</p>
                    <Link to={electionsPath()} className="mt-3 inline-block text-accent hover:text-white">{t('regionPage.viewHistory')}</Link>
                  </div>
                )}
              </SectionPanel>

              {childRegions.length > 0 ? (
                <SectionPanel
                  title={t('regionPage.districtGuide')}
                  eyebrow={t('regionPage.nextLevel')}
                  action={
                    <Link to={peoplePath({ region: publicRegionId })} className="text-xs text-accent hover:text-white">
                      {t('regionPage.viewPeople')}
                    </Link>
                  }
                >
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {childRegions.map((child) => (
                      <Link
                        key={child.id}
                        to={regionPath(child.id)}
                        className="border border-line/70 bg-bg/35 px-4 py-3 transition hover:border-accent/55 hover:bg-accent/5 focus:outline-none focus:ring-2 focus:ring-accent/35"
                      >
                        <p className="font-display text-sm text-white">{child.label}</p>
                        <p className="mt-1 line-clamp-2 text-xs text-slate-500">{child.note}</p>
                      </Link>
                    ))}
                  </div>
                </SectionPanel>
              ) : null}
            </section>

            {!isHistoricalCountyRegion(regionNode) ? (
              <aside className="min-w-0">
                <LocalOfficeSummaryPanel regionId={safeRegionId} />
              </aside>
            ) : null}
          </div>
        </div>
      ) : loadStatus === 'loading' ? (
        <section className="border border-line/70 bg-panel p-6 text-sm text-slate-300" aria-live="polite">
          <h1 className="font-display text-2xl text-white">{t('regionPage.loading')}</h1>
          <p className="mt-3">{t('regionPage.loadingBody')}</p>
        </section>
      ) : (
        <section className="border border-line/70 bg-panel p-6 text-sm text-slate-300">
          <h1 className="font-display text-2xl text-white">{t('regionPage.notFound')}</h1>
          <p className="mt-3">{t('regionPage.notFoundBody')}</p>
          <Link to="/elections/explore" className="mt-5 inline-block text-accent hover:text-white">{t('regionPage.back')}</Link>
        </section>
      )}
    </AppShell>
  );
}
