import { hasCandidatePerson } from '../lib/candidateIdentity';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { loadOfficial2026RaceResult } from '../lib/official2026RaceResults';
import { applyOfficialRaceResult, hasPublishedCandidateOutcomes, type OfficialRaceResult } from '../lib/officialRaceResult';
import { isOpenVotingDate, isPollingClosedPendingResults } from '../lib/electionTiming';
import { AppShell } from '../components/AppShell';
import { CandidateComparisonPanel } from '../components/CandidateComparisonPanel';
import { ArchivePortrait } from '../components/ArchiveDirectory';
import { ArchiveRaceSnapshot } from '../components/ArchiveRaceSnapshot';
import { CandidateSpriteCreditLink } from '../components/CandidateSpriteCreditLink';
import { ElectionBreadcrumbs } from '../components/ElectionBreadcrumbs';
import { HudStatCard } from '../components/HudStatCard';
import { PartyListRacePanel } from '../components/PartyListRacePanel';
import { PixelFrame } from '../components/PixelFrame';
import { SectionPanel } from '../components/SectionPanel';
import { ballotMappings2026 } from '../data/ballotMappings2026';
import { buildElectionEvents, getElectionEventForRace, getRaceRegionGroup } from '../data/electionEvents';
import { isCandidateElected, isEffectiveCandidate, translateCandidateStatus, translateElectionEventTitle, translateElectionStatus, translateRaceCategory, translateRaceStatus, translateRaceType } from '../data/electionI18n';
import { getRaceCategory } from '../data/electionLabels';
import { useI18n, type Translate } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import { refreshConfiguredPublicDataProvider } from '../lib/publicDataProviderFactory';
import type { PublicRaceDetailData } from '../lib/publicDataProvider';
import { observeComparisonSources, type ComparisonGazetteState } from '../lib/releaseGazetteComparison';
import { getPreviousPartyName, normalizePartyLabel, toPartyThemeKey } from '../lib/personData';
import { comparisonAnchorId } from '../lib/socialSharing';
import { groupRaceCandidates, sortRaceCandidateGroupsByVotes, isPresidentialTicketRace, type CandidateIncumbencyBadge } from '../lib/raceCandidateGroups';
import { electionEventPath, electionsPath, personPath } from '../routes/routePaths';
import { partyTheme } from '../styles/partyThemes';
import type { PublicCandidate, PublicCandidateAssetDocument, PublicPersonProfile } from '../types/publicViews';

function formatNumber(value: number | null, locale: string) {
  return value === null ? '—' : new Intl.NumberFormat(locale).format(value);
}

function formatPercent(value: number | null) {
  return value === null ? '—' : `${value.toFixed(2)}%`;
}

function getCandidateNumber(candidate: PublicCandidate) {
  const value = Number.parseInt(candidate.candidate_no ?? '', 10);
  return Number.isFinite(value) ? value : Number.MAX_SAFE_INTEGER;
}

function compareCandidates(left: PublicCandidate, right: PublicCandidate, locale: string) {
  const numberDiff = getCandidateNumber(left) - getCandidateNumber(right);
  if (numberDiff !== 0) return numberDiff;
  return left.person_name.localeCompare(right.person_name, locale);
}

function translateIncumbencyBadge(badge: CandidateIncumbencyBadge, t: Translate) {
  switch (badge.kind) {
    case 'seeking_reelection':
      return t('race.incumbent');
    case 'reelected':
      return t('race.reelectionSucceeded');
    case 'reelection_failed':
      return t('race.reelectionFailed');
    case 'current_other_office':
    case 'former_other_office':
      return t('race.priorElectedOffice', { office: badge.office ?? '' });
  }
}

export function RacePage() {
  const { language, t } = useI18n();
  const { raceId } = useParams();
  const safeRaceId = raceId ?? '';
  const [searchParams, setSearchParams] = useSearchParams();
  const comparisonRegion = useRef<HTMLDivElement>(null);
  const [detail, setDetail] = useState<PublicRaceDetailData>({
    race: null,
    election: null,
    candidates: [],
    partyAffiliations: [],
    partyListResults: [],
    referendumQuestion: null,
    referendumOptions: [],
    referendumRegionResults: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [comparisonResult, setComparisonResult] = useState<{ key: string; status: 'loading' | 'ready' | 'error'; profiles: PublicPersonProfile[]; gazette: ComparisonGazetteState } | null>(null);
  const [comparisonAttempt, setComparisonAttempt] = useState(0);
  const [rosterSort,setRosterSort] = useState<'number'|'votes'>('number');
  const [assetDocumentsState, setAssetDocumentsState] = useState<{ key: string; documents: PublicCandidateAssetDocument[]; status: 'loading' | 'ready' | 'error' } | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.matchMedia('(max-width: 767px)').matches);

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 767px)');
    const updateMobileViewport = () => setIsMobileViewport(mobileViewport.matches);
    updateMobileViewport();
    mobileViewport.addEventListener('change', updateMobileViewport);
    return () => mobileViewport.removeEventListener('change', updateMobileViewport);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    setDetail({
      race: null,
      election: null,
      candidates: [],
      partyAffiliations: [],
      partyListResults: [],
      referendumQuestion: null,
      referendumOptions: [],
      referendumRegionResults: [],
    });

    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadRaceDetail(safeRaceId))
      .then((nextDetail) => {
        if (active) setDetail(nextDetail);
      })
      .catch((error: unknown) => {
        if (active) setLoadError(true);
        if (import.meta.env.DEV) console.warn('Failed to load race detail', error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadAttempt, safeRaceId]);

  const { race, election } = detail;
  const officialMapping = race?.race_id === safeRaceId
    ? ballotMappings2026.find((mapping) => mapping.raceId === safeRaceId)
    : undefined;
  const [officialResult, setOfficialResult] = useState<{
    raceId: string;
    status: 'ready' | 'error';
    result: OfficialRaceResult | null;
  } | null>(null);
  useEffect(() => {
    if (!officialMapping) return;
    let active = true;
    void loadOfficial2026RaceResult(officialMapping.id, officialMapping.countyCode)
      .then((result) => { if (active) setOfficialResult({ raceId: safeRaceId, status: 'ready', result }); })
      .catch((error: unknown) => {
        if (active) setOfficialResult({ raceId: safeRaceId, status: 'error', result: null });
        if (import.meta.env.DEV) console.warn('Failed to load official race results', error);
      });
    return () => { active = false; };
  }, [officialMapping, safeRaceId]);
  const officialLoad = officialMapping && officialResult?.raceId === safeRaceId ? officialResult : null;
  const officialSnapshot = officialLoad?.result ?? null;
  const officialLoading = Boolean(officialMapping && !officialLoad);
  const officialLoadFailed = officialLoad?.status === 'error';
  const roster = useMemo(
    () => detail.candidates.filter(isEffectiveCandidate).slice().sort((left, right) => compareCandidates(left, right, language)),
    [detail.candidates, language],
  );
  const { candidates, unmatched, resultsConflict } = useMemo(
    () => applyOfficialRaceResult(roster, officialSnapshot),
    [roster, officialSnapshot],
  );
  const shownOfficialResult = resultsConflict ? null : officialSnapshot;
  const effectiveRaceStatus = shownOfficialResult ? 'completed' : race?.status;
  const candidateGroups = useMemo(
    () => groupRaceCandidates(candidates.slice().sort((left, right) => compareCandidates(left, right, language)), race?.title, effectiveRaceStatus),
    [candidates, race?.title, effectiveRaceStatus, language],
  );
  const isPresidentialTicket = isPresidentialTicketRace(race?.title);
  const candidatePersonIds = useMemo(
    () => new Set(candidates.map((candidate) => candidate.person_id).filter(Boolean)),
    [candidates],
  );
  const assetDocumentCandidateIds = useMemo(
    () => Array.from(new Set(roster.map((candidate) => candidate.candidate_id))).sort(),
    [roster],
  );
  const assetDocumentKey = assetDocumentCandidateIds.join(',');
  const supportsAssetDeclarationDocuments = election?.year === 2026 && (
    race?.race_type === 'municipality_mayor'
    || race?.race_type === 'county_mayor'
    || race?.race_type === 'city_councilor'
    || race?.race_type === 'county_councilor'
  );
  useEffect(() => {
    if (!supportsAssetDeclarationDocuments || !assetDocumentKey) {
      setAssetDocumentsState({ key: '', documents: [], status: 'ready' });
      return;
    }
    let active = true;
    setAssetDocumentsState({ key: assetDocumentKey, documents: [], status: 'loading' });
    void publicDataProvider.loadCandidateAssetDocuments(assetDocumentCandidateIds)
      .then((documents) => {
        if (active) setAssetDocumentsState({ key: assetDocumentKey, documents, status: 'ready' });
      })
      .catch((error: unknown) => {
        if (active) setAssetDocumentsState({ key: assetDocumentKey, documents: [], status: 'error' });
        if (import.meta.env.DEV) console.warn('Failed to load candidate asset declaration documents', error);
      });
    return () => { active = false; };
  }, [assetDocumentCandidateIds, assetDocumentKey, supportsAssetDeclarationDocuments]);
  const assetDocuments = useMemo(
    () => assetDocumentsState?.key === assetDocumentKey ? assetDocumentsState.documents : [],
    [assetDocumentsState, assetDocumentKey],
  );
  const assetDocumentsByCandidate = useMemo(() => {
    const grouped = new Map<string, typeof assetDocuments>();
    for (const document of assetDocuments) {
      const items = grouped.get(document.candidate_id) ?? [];
      items.push(document);
      grouped.set(document.candidate_id, items);
    }
    for (const documents of grouped.values()) {
      documents.sort((left, right) => left.document_id.localeCompare(right.document_id));
    }
    return grouped;
  }, [assetDocuments]);
  const comparisonLimit = isMobileViewport ? 3 : 4;
  const selectedPersonIds = useMemo(
    () => Array.from(new Set((searchParams.get('compare') ?? '').split(',').filter(Boolean)))
      .filter((personId) => candidatePersonIds.has(personId))
      .slice(0, comparisonLimit),
    [candidatePersonIds, comparisonLimit, searchParams],
  );
  const selectedCandidates = selectedPersonIds
    .map((personId) => candidates.find((candidate) => candidate.person_id === personId))
    .filter((candidate): candidate is PublicCandidate => Boolean(candidate));
  const comparisonKey = selectedPersonIds.join(',');
  const comparisonRequestKey = `${safeRaceId}:${comparisonKey}`;
  const comparisonMatches = comparisonResult?.key === comparisonRequestKey;
  const comparisonProfiles = comparisonMatches ? comparisonResult.profiles : [];
  const comparisonLoading = selectedPersonIds.length >= 2 && (!comparisonMatches || comparisonResult.status === 'loading');
  const comparisonError = comparisonMatches && comparisonResult.status === 'error';
  const electedCount = shownOfficialResult
    ? shownOfficialResult.rows.filter((row) => row[4]).length
    : hasPublishedCandidateOutcomes(candidates)
      ? candidateGroups.filter((group) => group.isElected).length
      : null;
  useEffect(() => {
    const personIds = comparisonKey ? comparisonKey.split(',') : [];
    if (personIds.length < 2) {
      setComparisonResult(null);
      return;
    }

    const mapping = ballotMappings2026.find(row => row.raceId === safeRaceId);
    setComparisonResult({
      key: comparisonRequestKey,
      status: 'loading',
      profiles: [],
      gazette: { status: mapping ? 'loading' : 'ready', race: null },
    });
    const gazette = mapping
      ? import('virtual:pow-gazette-races').then(module => module.loadReleaseGazetteRace(mapping.id, safeRaceId))
      : Promise.resolve(null);
    return observeComparisonSources(publicDataProvider.loadPersonProfiles(personIds), gazette, {
      onProfiles: (profiles) => setComparisonResult((previous) => previous?.key === comparisonRequestKey
        ? { ...previous, status: 'ready', profiles } : previous),
      onProfilesError: (error) => {
        setComparisonResult((previous) => previous?.key === comparisonRequestKey
          ? { ...previous, status: 'error', profiles: [] } : previous);
        if (import.meta.env.DEV) console.warn('Failed to load candidate comparison profiles', error);
      },
      onGazette: (result) => setComparisonResult((previous) => previous?.key === comparisonRequestKey
        ? { ...previous, gazette: result } : previous),
    });
  }, [comparisonKey, comparisonRequestKey, comparisonAttempt, safeRaceId]);

  const events = buildElectionEvents(election ? [election] : [], race ? [race] : []);
  const event = getElectionEventForRace(events, race);
  const backPath = event ? electionEventPath(event.key) : electionsPath();

  function updateComparison(personId: string, selected: boolean) {
    const nextIds = selected
      ? [...selectedPersonIds, personId].slice(0, comparisonLimit)
      : selectedPersonIds.filter((selectedId) => selectedId !== personId);
    const nextSearchParams = new URLSearchParams(searchParams);
    if (nextIds.length > 0) nextSearchParams.set('compare', nextIds.join(','));
    else nextSearchParams.delete('compare');
    setSearchParams(nextSearchParams, { replace: true });
  }

  if (!race) {
    const snapshotMapping=ballotMappings2026.find(m=>m.raceId===safeRaceId&&(m.office==='mayor'||m.office==='councilor'));
    if (!loading && snapshotMapping) return <AppShell><ArchiveRaceSnapshot key={snapshotMapping.id} mapping={snapshotMapping} onRetry={()=>setLoadAttempt(attempt=>attempt+1)}/></AppShell>;
    return (
      <AppShell>
        <PixelFrame
          title={loading || loadError ? t('race.loadingTitle') : t('race.notFoundTitle')}
          action={<Link to={electionsPath()} className="text-[11px] uppercase tracking-[0.22em] text-accent">{t('race.backYears')}</Link>}
        >
          {loadError ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-300">{t('app.loadError')}</p>
              <button
                type="button"
                className="pixel-button"
                onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              >
                {t('app.retry')}
              </button>
            </div>
          ) : (
            <p className="text-sm text-slate-300">
              {loading ? t('race.loadingBody') : t('race.notFoundBody')}
            </p>
          )}
        </PixelFrame>
      </AppShell>
    );
  }

  const category = getRaceCategory(race);
  const region = getRaceRegionGroup(race);
  const eventTitle = event ? translateElectionEventTitle(event, t) : election?.name ?? race.election_name;
  const eventRootPath = event ? electionEventPath(event.key) : electionsPath();
  const eventRegionPath = event
    ? `${eventRootPath}?${new URLSearchParams({ region: region.key }).toString()}`
    : eventRootPath;
  const eventCategoryPath = event
    ? `${eventRootPath}?${new URLSearchParams({ category: category.key, region: region.key }).toString()}`
    : eventRootPath;
  const isReferendum = race.race_type === 'referendum';
  const isPartyList = race.race_type === 'party_list_legislator';
  const partyListSeatCount = detail.partyListResults.reduce((sum, result) => sum + result.allocated_seats, 0);
  const referendumQuestion = detail.referendumQuestion;
  const isReferendumPending = referendumQuestion?.result_status === 'pending';
  const referendumOptions = detail.referendumOptions.slice().sort((left, right) => left.display_order - right.display_order);
  const referendumRegionResults = detail.referendumRegionResults.slice().sort((left, right) => (
    left.region_name.localeCompare(right.region_name, language)
  ));
  const referendumOutcome = referendumQuestion?.result_status === 'passed'
    ? t('race.referendumPassed')
    : referendumQuestion?.result_status === 'not_passed'
      ? t('race.referendumNotPassed')
      : t('race.referendumPending');
  const voteDate = race.voting_date ?? election?.voting_date ?? null;
  const now = new Date();
  const referendumAwaitingResult = isReferendumPending && !!voteDate && !isOpenVotingDate(voteDate, now);
  const raceStatusLabel = shownOfficialResult ? translateRaceStatus('completed', t) : isPollingClosedPendingResults(race.status, voteDate, now) ? t('elections.pollingClosed') : translateRaceStatus(race.status, t);
  const electionStatusLabel = election ? (isPollingClosedPendingResults(election.status, election.voting_date, now) ? t('elections.pollingClosed') : translateElectionStatus(election.status, t)) : null;

  return (
    <AppShell>
      <div className="space-y-4">
        <ElectionBreadcrumbs
          items={[
            { label: eventTitle, to: eventRootPath },
            { label: region.label, to: eventRegionPath },
            { label: translateRaceCategory(category.key, t), to: eventCategoryPath },
            { label: race.title },
          ]}
        />
        <PixelFrame
          className="archive-race-frame"
          title={t('race.detailTitle')}
          action={<Link to={backPath} className="text-[11px] uppercase tracking-[0.22em] text-accent">{t('race.backOverview')}</Link>}
        >
          <section className="archive-race-hero grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.34fr)]">
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-[0.22em] text-accent">{race.voting_date ?? election?.voting_date ?? t('race.voteDatePending')}</p>
              <h1 className="mt-2 break-words font-display text-3xl text-white sm:text-4xl">{race.title}</h1>
              <p className="mt-3 text-sm leading-6 text-slate-300">
                {eventTitle} · {translateRaceCategory(category.key, t)} · {region.label}
              </p>
              <div data-race-badges className="mt-4 flex flex-wrap gap-2 text-xs text-slate-300">
                <span className="pixel-corners border border-line/70 bg-bg/35 px-2 py-1">{translateRaceType(race.race_type, t)}</span>
                <span className="pixel-corners border border-line/70 bg-bg/35 px-2 py-1">{raceStatusLabel}</span>
                {!shownOfficialResult && electionStatusLabel && electionStatusLabel !== raceStatusLabel ? (
                  <span className="pixel-corners border border-line/70 bg-bg/35 px-2 py-1">{electionStatusLabel}</span>
                ) : null}
              </div>
            </div>
            <div className="archive-race-stats grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-1">
              {isReferendum ? (
                <>
                  <HudStatCard label={t('race.referendumOutcome')} value={<span className="font-display text-xl text-signal">{referendumOutcome}</span>} />
                  <HudStatCard
                    label={t(isReferendumPending ? 'race.referendumVotingDate' : 'race.referendumTurnout')}
                    value={<span className="font-display text-xl text-white">{isReferendumPending ? race.voting_date ?? t('race.voteDatePending') : formatPercent(referendumQuestion?.turnout_rate ?? null)}</span>}
                  />
                  <HudStatCard label={t('race.region')} value={<span className="font-display text-xl text-white">{referendumQuestion?.jurisdiction_name ?? region.label}</span>} />
                </>
              ) : isPartyList ? (
                <>
                  <HudStatCard label={t('race.partyListParties')} value={<span className="font-display text-xl text-white">{detail.partyListResults.length}</span>} />
                  <HudStatCard label={t('race.partyListSeats')} value={<span className="font-display text-xl text-signal">{partyListSeatCount}</span>} />
                  <HudStatCard label={t('race.region')} value={<span className="font-display text-xl text-white">{region.label}</span>} />
                </>
              ) : (
                <>
                  <HudStatCard label={t(isPresidentialTicket ? 'race.candidateTickets' : 'race.candidates')} value={<span className="font-display text-xl text-white">{candidateGroups.length}</span>} />
                  <HudStatCard label={t('race.elected')} value={<span className={electedCount === null ? 'font-display text-base text-slate-300' : 'font-display text-xl text-signal'}>{electedCount ?? t(officialLoadFailed ? 'race.resultLoadFailed' : officialLoading ? 'race.resultLoading' : 'race.resultNotCollected')}</span>} />
                  <HudStatCard label={t('race.region')} value={<span className="font-display text-xl text-white">{region.label}</span>} />
                </>
              )}
            </div>
          </section>
        </PixelFrame>

        {isReferendum ? (
          <SectionPanel title={t(isReferendumPending ? 'race.referendumDetails' : 'race.referendumResult')} eyebrow={t('race.publicData')}>
            {referendumQuestion ? (
              <div className="space-y-4">
                <div className="pixel-corners border border-line/70 bg-bg/35 p-4">
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('race.referendumProposal')}</p>
                  <p className="mt-3 text-base leading-7 text-white">{referendumQuestion.proposal_text}</p>
                </div>
                {isReferendumPending ? (
                  <div className="pixel-corners border border-signal/45 bg-signal/8 p-4" data-referendum-pending role="status">
                    <p className="font-display text-xl text-signal">{t(referendumAwaitingResult ? 'race.referendumResultMissing' : 'race.referendumVotingPending')}</p>
                    <p className="mt-2 text-sm leading-6 text-slate-300">
                      {t(referendumAwaitingResult ? 'race.referendumResultMissingBody' : 'race.referendumVotingPendingBody', { date: voteDate ?? t('race.voteDatePending') })}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 md:grid-cols-2">
                      {referendumOptions.map((option) => (
                        <div key={option.option_id} className="pixel-corners border border-line/70 bg-panelAlt/45 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <p className="font-display text-2xl text-white">{option.label}</p>
                            <p className="font-display text-xl text-accent">{formatPercent(option.vote_rate)}</p>
                          </div>
                          <p className="mt-3 text-sm text-slate-300">{formatNumber(option.vote_count, language)} {t('race.referendumVotesUnit')}</p>
                        </div>
                      ))}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <HudStatCard label={t('race.referendumEligibleVoters')} value={<span className="font-display text-lg text-white">{formatNumber(referendumQuestion.eligible_voters, language)}</span>} />
                      <HudStatCard label={t('race.referendumTotalVotes')} value={<span className="font-display text-lg text-white">{formatNumber(referendumQuestion.total_votes, language)}</span>} />
                      <HudStatCard label={t('race.referendumValidVotes')} value={<span className="font-display text-lg text-white">{formatNumber(referendumQuestion.valid_votes, language)}</span>} />
                      <HudStatCard label={t('race.referendumInvalidVotes')} value={<span className="font-display text-lg text-white">{formatNumber(referendumQuestion.invalid_votes, language)}</span>} />
                    </div>
                  </>
                )}
                {referendumQuestion.approval_rule ? (
                  <div className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm leading-6 text-slate-300">
                    <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('race.referendumApprovalRule')}</p>
                    <p className="mt-2">{referendumQuestion.approval_rule}</p>
                  </div>
                ) : null}
                {referendumRegionResults.length > 0 ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-end justify-between gap-2">
                      <h2 className="font-display text-2xl text-white">{t('race.referendumRegionBreakdown')}</h2>
                      <p className="text-xs text-slate-500">{t('race.referendumRegionCount', { count: referendumRegionResults.length })}</p>
                    </div>
                    <div className="overflow-x-auto pixel-corners border border-line/70">
                      <div className="min-w-[980px]">
                        <div className="grid grid-cols-[minmax(130px,1fr)_repeat(7,minmax(100px,0.72fr))] gap-3 border-b border-line/70 bg-panelAlt/55 px-4 py-2 text-xs uppercase tracking-[0.12em] text-slate-500">
                          <span>{t('race.referendumRegion')}</span>
                          <span className="text-right">{t('race.referendumEligibleVoters')}</span>
                          <span className="text-right">{t('race.referendumYesVotes')}</span>
                          <span className="text-right">{t('race.referendumYesRate')}</span>
                          <span className="text-right">{t('race.referendumNoVotes')}</span>
                          <span className="text-right">{t('race.referendumNoRate')}</span>
                          <span className="text-right">{t('race.referendumInvalidVotes')}</span>
                          <span className="text-right">{t('race.referendumTurnout')}</span>
                        </div>
                        <div className="divide-y divide-line/60">
                          {referendumRegionResults.map((result) => {
                            const validVotes = result.yes_votes !== null && result.no_votes !== null
                              ? result.yes_votes + result.no_votes
                              : null;
                            const yesRate = validVotes !== null && validVotes > 0 && result.yes_votes !== null
                              ? result.yes_votes * 100 / validVotes
                              : null;
                            const noRate = validVotes !== null && validVotes > 0 && result.no_votes !== null
                              ? result.no_votes * 100 / validVotes
                              : null;

                            return (
                              <div key={result.result_id} className="grid grid-cols-[minmax(130px,1fr)_repeat(7,minmax(100px,0.72fr))] gap-3 px-4 py-3 text-sm text-slate-300">
                                <a href={result.source_url} className="font-medium text-white hover:text-accent" title={t('race.viewElectionSource')}>{result.region_name}</a>
                                <span className="text-right tabular-nums">{formatNumber(result.eligible_voters, language)}</span>
                                <span className="text-right tabular-nums">{formatNumber(result.yes_votes, language)}</span>
                                <span className="text-right tabular-nums">{formatPercent(yesRate)}</span>
                                <span className="text-right tabular-nums">{formatNumber(result.no_votes, language)}</span>
                                <span className="text-right tabular-nums">{formatPercent(noRate)}</span>
                                <span className="text-right tabular-nums">{formatNumber(result.invalid_votes, language)}</span>
                                <span className="text-right tabular-nums">{formatPercent(result.turnout_rate)}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-sm leading-6 text-slate-300">{t('race.referendumPendingData')}</p>
            )}
          </SectionPanel>
        ) : null}

        {isPartyList ? (
          <PartyListRacePanel
            results={detail.partyListResults}
            candidates={candidates}
            language={language}
            t={t}
          />
        ) : null}

        {!isReferendum && !isPartyList ? <SectionPanel title={candidateGroups.length > 0 ? t('race.listTitle') : t('race.listFallbackTitle')} eyebrow={t('race.roster')}>
          {assetDocumentsState?.key === assetDocumentKey && assetDocumentsState.status === 'error' ? (
            <p role="status" className="mb-3 text-xs text-amber-200">{t('race.assetDeclarationDocumentsUnavailable')}</p>
          ) : null}
          {officialLoadFailed ? (
            <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-2 text-xs text-amber-200" role="status" data-official-result-error>
              <span>{t('race.officialResultLoadError')}</span>
              <button className="text-accent underline" type="button" onClick={() => window.location.reload()}>{t('race.officialResultRetry')}</button>
              <a className="text-accent underline" href="https://vote.cec.gov.tw/2026-local/zh-TW/indexP.html" target="_blank" rel="noreferrer">{t('race.openCecResults')}</a>
            </div>
          ) : null}
          {resultsConflict && officialSnapshot ? (
            <p className="mb-3 flex flex-wrap gap-x-3 gap-y-2 text-xs text-amber-200" role="status" data-official-result-conflict>
              <span>{t(officialSnapshot.supersedes ? 'race.correctedResultConflict' : 'race.officialResultConflict')}</span>
              <a className="text-accent underline" href={officialSnapshot.source} target="_blank" rel="noreferrer">{t(officialSnapshot.supersedes ? 'race.correctedResultSource' : 'race.officialResultSource')}</a>
            </p>
          ) : null}
          {shownOfficialResult ? (
            <p className="mb-3 flex flex-wrap gap-x-3 gap-y-2 text-xs text-slate-300">
              <a className="text-accent underline" href={shownOfficialResult.source} target="_blank" rel="noreferrer">{t(shownOfficialResult.supersedes ? 'race.correctedResultSource' : 'race.officialResultSource')}</a>
            </p>
          ) : null}
          {shownOfficialResult && unmatched.length > 0 ? (
            <details className="mb-3 border border-line/70 px-3 py-2" data-official-unmatched-results>
              <summary className="cursor-pointer text-sm text-slate-200">{t('race.officialUnmatchedResults')}</summary>
              <ul className="mt-2 divide-y divide-line/60 text-sm text-slate-300">
                {unmatched.map(([no, name, votes, rate, elected]) => (
                  <li className="flex flex-wrap gap-x-3 py-2" key={no}>
                    <span>#{no} {name}</span>
                    <span className="tabular-nums">{formatNumber(votes, language)} · {formatPercent(rate)}</span>
                    {elected ? <span className="text-signal">{t('race.elected')}</span> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {candidateGroups.length > 0 ? (
            <div className="archive-race-roster overflow-hidden pixel-corners border border-line/70">
              <div className="archive-roster-tools"><label>{language==='en'?'Sort':'排序'} <select aria-label={language==='en'?'Candidate order':'候選人排序'} className="archive-search-field" value={rosterSort} onChange={e=>setRosterSort(e.target.value==='votes'?'votes':'number')}><option value="number">{language==='en'?'Ballot number':'號次'}</option><option value="votes" disabled={!candidateGroups.some(g=>g.representative.vote_count!==null)}>{language==='en'?'Votes (high to low)':'票數（高到低）'}</option></select></label></div>
              <div className="hidden gap-3 border-b border-line/70 bg-panelAlt/55 px-4 py-2 text-xs uppercase tracking-[0.16em] text-slate-500 lg:grid lg:grid-cols-[44px_72px_minmax(150px,1fr)_minmax(120px,0.55fr)_96px_100px_96px]">
                <span>{t('race.compareSelect')}</span>
                <span>{t('race.number')}</span>
                <span>{t('race.name')}</span>
                <span>{t('race.party')}</span>
                <span>{t('race.status')}</span>
                <span>{t('race.votes')}</span>
                <span>{t('race.voteRate')}</span>
              </div>
              <div className="divide-y divide-line/60">
                {(rosterSort==='votes'?sortRaceCandidateGroupsByVotes(candidateGroups):candidateGroups).map((group) => {
                  const candidate = group.representative;
                  const statusCandidate = group.members.find(isCandidateElected) ?? candidate;
                  const partyLabel = normalizePartyLabel(candidate.party ?? candidate.person_party);
                  const previousPartyName = group.members.length === 1
                    ? getPreviousPartyName(
                        detail.partyAffiliations.filter((affiliation) => affiliation.person_id === candidate.person_id),
                        partyLabel,
                        candidate.election_year,
                      )
                    : null;
                  const theme = partyTheme[toPartyThemeKey(partyLabel)];
                  const memberPositions = Array.from(new Set(
                    group.members
                      .map((member) => member.person_position)
                      .filter((position): position is string => Boolean(position)),
                  )).join('、');
                  const rowContent = (
                    <>
                      <div className="flex flex-col items-center gap-1 max-lg:row-span-4">
                        {group.members.filter(hasCandidatePerson).map((member) => {
                          const isSelected = selectedPersonIds.includes(member.person_id);
                          const selectionDisabled = !member.person_id || (!isSelected && selectedPersonIds.length >= comparisonLimit);
                          return (
                            <label
                              key={member.candidate_id}
                              className="flex h-11 w-11 items-center justify-center lg:h-6 lg:w-6"
                              title={selectionDisabled ? t(isMobileViewport ? 'race.compareMobileLimit' : 'race.compareLimit') : t('race.compareSelect')}
                            >
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={selectionDisabled}
                                onChange={(event) => updateComparison(member.person_id, event.target.checked)}
                                className="archive-candidate-check h-5 w-5 disabled:cursor-not-allowed disabled:opacity-30 lg:h-4 lg:w-4"
                                aria-label={`${t('race.compareSelect')} ${member.person_name}`}
                              />
                            </label>
                          );
                        })}
                      </div>
                      <p className="text-sm text-slate-300 max-lg:col-start-2 max-lg:row-start-1">
                        <span className="mr-2 text-[10px] uppercase tracking-[0.14em] text-slate-500 lg:hidden">{t('race.number')}</span>
                        {candidate.candidate_no ?? '—'}
                      </p>
                      <div className="archive-candidate-identity min-w-0 max-lg:col-start-2 max-lg:row-start-2">
                        <div className="archive-candidate-portraits">{group.members.filter(hasCandidatePerson).map(member=><ArchivePortrait key={member.candidate_id} personId={member.person_id} name={member.person_name}/>)}</div>
                        <div className="archive-candidate-info min-w-0">
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                          {group.members.map((member, index) => (
                            <span key={`${group.key}:${member.candidate_id}`} className="inline-flex min-w-0 items-center gap-x-2">
                              {member.person_id ? (
                                <Link to={personPath(member.person_id)} className="truncate font-display text-lg text-white hover:text-accent">
                                  {member.person_name}
                                </Link>
                              ) : <span data-registration-name className="truncate font-display text-lg text-white">{member.person_name}</span>}
                              {index < group.members.length - 1 ? <span className="text-slate-600">/</span> : null}
                            </span>
                          ))}
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-500">{memberPositions || race.title}</p>
                        {group.members.flatMap((member) => assetDocumentsByCandidate.get(member.candidate_id) ?? []).map((document) => {
                          let safeUrl: string | null = null;
                          try {
                            const parsed = new URL(document.source_url);
                            if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) safeUrl = parsed.href;
                          } catch { /* Invalid published URLs are not rendered as links. */ }
                          return safeUrl ? (
                            <a key={document.document_id} href={safeUrl} target="_blank" rel="noreferrer" className="mr-2 mt-1 inline-block text-xs text-accent underline underline-offset-4">
                              {t('race.assetDeclarationDocuments')} · {t('race.assetDeclarationDocumentNumber', { number: (assetDocumentsByCandidate.get(document.candidate_id) ?? []).findIndex((item) => item.document_id === document.document_id) + 1 })} ↗
                            </a>
                          ) : null;
                        })}
                        {group.members.some((member) => (assetDocumentsByCandidate.get(member.candidate_id)?.length ?? 0) > 0) ? (
                          <p className="mt-1 text-[11px] text-slate-500">{t('race.assetDeclarationAmountNotReviewed')}</p>
                        ) : null}
                        {group.members.filter(hasCandidatePerson).map(member=><CandidateSpriteCreditLink key={member.candidate_id} personId={member.person_id}/>)}
                        </div>
                      </div>
                      <div className="min-w-0 max-lg:col-start-2 max-lg:row-start-3">
                        <span
                          className="theme-party-chip pixel-corners inline-block max-w-full truncate border px-2 py-1 text-xs"
                          style={{ borderColor: theme.accent, backgroundColor: `${theme.primary}33`, color: theme.text }}
                        >
                          {partyLabel}
                        </span>
                        {previousPartyName ? (
                          <p className="mt-1 truncate text-[11px] text-slate-500">
                            {t('race.previousParty')}: {previousPartyName}
                          </p>
                        ) : null}
                      </div>
                      <div className="max-lg:col-start-2 max-lg:row-start-4">
                        <p className={group.isElected ? 'text-sm text-signal' : 'text-sm text-slate-300'}>
                          {translateCandidateStatus(statusCandidate, t)}
                        </p>
                        {group.incumbencyBadges.map((badge) => (
                          <span
                            key={badge.kind + ':' + (badge.office ?? '')}
                            className="mt-1 mr-1 inline-block border border-amber-300/50 bg-amber-300/10 px-2 py-0.5 text-[11px] text-amber-200"
                            data-incumbent-badge
                          >
                            {translateIncumbencyBadge(badge, t)}
                          </span>
                        ))}
                      </div>
                      <p className="text-right text-sm text-slate-300 max-lg:col-start-3 max-lg:row-start-1">
                        <span className="block text-[10px] uppercase tracking-[0.14em] text-slate-500 lg:hidden">{t('race.votes')}</span>
                        {formatNumber(candidate.vote_count, language)}
                      </p>
                      <p className="text-right text-sm text-slate-300 max-lg:col-start-3 max-lg:row-start-2">
                        <span className="block text-[10px] uppercase tracking-[0.14em] text-slate-500 lg:hidden">{t('race.voteRate')}</span>
                        {formatPercent(candidate.vote_rate)}
                      </p>
                    </>
                  );
                  const rowClassName = 'grid grid-cols-[44px_minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-3 py-4 transition hover:bg-accent/8 sm:px-4 lg:grid-cols-[44px_72px_minmax(150px,1fr)_minmax(120px,0.55fr)_96px_100px_96px] lg:gap-3 lg:py-3';

                  return <div key={group.key} className={rowClassName}>{rowContent}</div>;
                })}
              </div>
            </div>
          ) : (
            <div className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm leading-6 text-slate-300">
              <p>{t('race.emptyCandidates')}</p>
            </div>
          )}
          {candidatePersonIds.size > 0 ? (
            <div className="mt-4 flex flex-col gap-2 border-t border-line/50 pt-4 text-sm sm:flex-row sm:items-center sm:justify-between">
              <p className="text-slate-400"><span className="md:hidden">{t('race.compareMobileHint')}</span><span className="hidden md:inline">{t('race.compareHint')}</span></p>
              <p className={selectedPersonIds.length >= 2 ? 'text-signal' : 'text-accent'}>
                {t('race.compareSelected', { count: selectedPersonIds.length, limit: comparisonLimit })}
              </p>
            </div>
          ) : null}
          {selectedCandidates.length >= 2 ? (
            <div className="pointer-events-none sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 mt-2 flex justify-end md:bottom-4">
              <button
                type="button"
                aria-controls={comparisonAnchorId}
                className="pointer-events-auto min-h-11 rounded border border-accent bg-panel px-4 text-sm font-semibold text-white shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                onClick={() => {
                  comparisonRegion.current?.focus({ preventScroll: true });
                  comparisonRegion.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
                }}
              >
                {language === 'en' ? `Compare ${selectedCandidates.length} candidates` : isMobileViewport ? `看 ${selectedCandidates.length} 人比較` : `比較 ${selectedCandidates.length} 人`} <span aria-hidden="true">↓</span>
              </button>
            </div>
          ) : null}
        </SectionPanel> : null}

        {!isReferendum && !isPartyList && selectedCandidates.length > 0 ? (
          <div ref={comparisonRegion} role="region" aria-label={t('race.compareTitle')} tabIndex={-1} className="scroll-mt-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
            <CandidateComparisonPanel
              candidates={selectedCandidates}
              raceRoster={detail.candidates}
              profiles={comparisonProfiles}
              gazetteRace={comparisonMatches ? comparisonResult.gazette.race : null}
              gazetteStatus={comparisonMatches ? comparisonResult.gazette.status : 'ready'}
              loading={comparisonLoading}
              error={comparisonError}
              onRetry={() => setComparisonAttempt(value => value + 1)}
              currentRaceId={race.race_id}
              raceTitle={race.title}
              raceOffice={translateRaceType(race.race_type, t)}
              raceRegion={race.region_name ?? ''}
              electionYear={election?.year ?? selectedCandidates[0]?.election_year ?? null}
              onRemove={(personId) => updateComparison(personId, false)}
            />
          </div>
        ) : null}

        <SectionPanel title={t('race.sources')} eyebrow={t('race.publicData')}>
          <div className="grid gap-3 text-sm leading-6 text-slate-300 md:grid-cols-2">
            <div className="pixel-corners border border-line/70 bg-bg/35 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('race.electionData')}</p>
              <p className="mt-2">{referendumQuestion?.source_name ?? election?.source_name ?? race.source_name ?? t('race.publicElectionData')}</p>
              {(referendumQuestion?.source_url ?? election?.source_url) ? <a href={referendumQuestion?.source_url ?? election?.source_url ?? undefined} className="mt-2 inline-block text-xs text-accent hover:text-white">{t('race.viewElectionSource')}</a> : null}
            </div>
            <div className="pixel-corners border border-line/70 bg-bg/35 p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('race.raceData')}</p>
              <p className="mt-2">{race.source_name ?? t('race.publicRaceData')}</p>
              {(referendumQuestion?.source_document_url ?? race.source_url) ? <a href={referendumQuestion?.source_document_url ?? race.source_url ?? undefined} className="mt-2 inline-block text-xs text-accent hover:text-white">{t('race.viewRaceSource')}</a> : null}
            </div>
          </div>
        </SectionPanel>
      </div>
    </AppShell>
  );
}
