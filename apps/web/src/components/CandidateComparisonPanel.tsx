import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { translateElectionResult } from '../data/electionI18n';
import { useI18n } from '../i18n';
import { hasCandidatePerson, type PersonLinkedCandidate } from '../lib/candidateIdentity';
import { releaseGazetteForComparison } from '../lib/releaseGazetteComparison';
import type { ReleaseGazetteRace } from '../types/releaseGazette';
import { platformContentForComparison } from '../lib/candidatePlatform';
import { getPreviousPartyName, normalizePartyLabel, toPartyThemeKey } from '../lib/personData';
import { buildCandidateComparisonShareUrl, comparisonAnchorId } from '../lib/socialSharing';
import { personPath } from '../routes/routePaths';
import { partyTheme } from '../styles/partyThemes';
import type { PublicCandidate, PublicPersonClaim, PublicPersonProfile } from '../types/publicViews';
import { SectionPanel } from './SectionPanel';
import { ArchivePortrait } from './ArchiveDirectory';
import { CandidateSpriteCreditLink } from './CandidateSpriteCreditLink';
import { ShareButton } from './ShareButton';

type CandidateComparisonPanelProps = {
  candidates: PublicCandidate[];
  profiles: PublicPersonProfile[];
  gazetteRace?: ReleaseGazetteRace | null;
  gazetteStatus?: 'loading' | 'ready' | 'unavailable';
  raceRoster?: readonly PublicCandidate[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  currentRaceId: string;
  raceTitle: string;
  raceOffice: string;
  raceRegion: string;
  electionYear: number | null;
  onRemove: (personId: string) => void;
};

function claimText(claim: PublicPersonClaim) {
  const platformText = claim.claim_json.platformText;
  if (typeof platformText === 'string' && platformText.trim()) return platformText.trim();
  return claim.claim_value?.trim() ?? null;
}

function uniqueValues(values: Array<string | null | undefined>, limit = 5) {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const rawValue of values) {
    const value = rawValue?.trim();
    if (!value) continue;
    const key = value.replace(/\s+/g, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
    if (output.length >= limit) break;
  }
  return output;
}

function profileValues(profile: PublicPersonProfile | null, claimType: PublicPersonClaim['claim_type']) {
  if (!profile) return [];
  return uniqueValues(
    profile.public_claims
      .filter((claim) => claim.claim_type === claimType)
      .map(claimText),
  );
}

function profileSources(profile: PublicPersonProfile | null) {
  if (!profile) return [];
  const sources = new Map<string, { name: string; url: string }>();
  [...profile.public_claims, ...profile.candidate_records].forEach((record) => {
    if (!record.source_url) return;
    const name = record.source_name?.trim() || record.source_url;
    if (!sources.has(record.source_url)) sources.set(record.source_url, { name, url: record.source_url });
  });
  return Array.from(sources.values()).slice(0, 5);
}

function TextList({ values, emptyLabel }: { values: string[]; emptyLabel: string }) {
  if (values.length === 0) return <p className="text-sm text-slate-500">{emptyLabel}</p>;
  return (
    <ul className="max-h-48 space-y-2 overflow-y-auto pr-2 text-sm leading-6 text-slate-200">
      {values.map((value) => <li key={value} className="border-l border-line/70 pl-3">{value}</li>)}
    </ul>
  );
}

function comparisonGridClass(count: number) {
  if (count >= 4) return 'grid-cols-2 md:grid-cols-4';
  return count === 3 ? 'grid-cols-3' : 'grid-cols-2';
}

function ComparisonRow({
  label,
  candidates,
  children,
}: {
  label: string;
  candidates: PersonLinkedCandidate[];
  children: (candidate: PersonLinkedCandidate) => ReactNode;
}) {
  const gridClass = comparisonGridClass(candidates.length);
  return (
    <section className="border-t border-line/60 py-4">
      <h4 className="mb-3 text-xs uppercase tracking-[0.16em] text-slate-500">{label}</h4>
      <div className={`grid gap-1.5 md:gap-4 ${gridClass}`}>
        {candidates.map((candidate) => (
          <div key={candidate.person_id} className="min-w-0 break-words border-l border-line/60 pl-1.5 md:pl-4">
            {children(candidate)}
          </div>
        ))}
      </div>
    </section>
  );
}

export function CandidateComparisonPanel({
  candidates: allCandidates,
  profiles,
  gazetteRace = null,
  gazetteStatus = 'ready',
  raceRoster,
  loading,
  error,
  onRetry,
  currentRaceId,
  raceTitle,
  raceOffice,
  raceRegion,
  electionYear,
  onRemove,
}: CandidateComparisonPanelProps) {
  const { language, t } = useI18n();
  const candidates = allCandidates.filter(hasCandidatePerson);
  const profilesByPersonId = new Map(profiles.map((profile) => [profile.person.person_id, profile]));
  const minWidth = Math.max(760, candidates.length * 280);
  const gridClass = comparisonGridClass(candidates.length);
  const candidateNames = candidates.map((candidate) => candidate.person_name).join(language === 'en' ? ', ' : '、');
  const platformByCandidateId = new Map(candidates.map((candidate) => {
    const profile = profilesByPersonId.get(candidate.person_id);
    return [candidate.candidate_id, {
      release: releaseGazetteForComparison(gazetteRace, candidate, profile, raceRoster),
      profile: platformContentForComparison(profile?.public_claims ?? [], candidate.candidate_id, currentRaceId),
    }];
  }));
  const comparisonImageContext = [
    electionYear && (language === 'en' ? String(electionYear) : String(electionYear) + ' 年'),
    raceRegion && !raceTitle.includes(raceRegion) ? raceRegion : '',
    raceTitle,
    raceOffice && !raceTitle.includes(raceOffice) ? raceOffice : '',
  ].filter(Boolean).join(' · ');
  const gazetteStatusLabel = gazetteStatus === 'loading' ? t('race.compareGazetteLoading')
    : gazetteStatus === 'unavailable' ? t('race.compareGazetteUnavailable') : undefined;
  const imageFooter = gazetteStatus === 'loading' ? t('share.comparisonGazettePending')
    : gazetteStatus === 'unavailable' ? t('share.comparisonGazetteUnavailable') : undefined;
  const comparisonImageRows = candidates.map((candidate) => {
    const selection = platformByCandidateId.get(candidate.candidate_id);
    const release = selection?.release;
    const platform = selection?.profile;
    const item = platform?.items[0];
    const bulletin = platform?.bulletin;
    return {
      name: candidate.person_name,
      number: (release?.ballot ?? candidate.candidate_no) ? t('race.number') + ' ' + (release?.ballot ?? candidate.candidate_no) : undefined,
      spritePersonId: candidate.person_id,
      status: release ? t(release.kind === 'summary' ? 'race.compareReviewedGazetteSummary' : release.kind === 'source' ? 'race.compareGazetteSourceOnly' : release.kind === 'text' && !release.excerpt ? 'race.compareBulletinAvailable' : 'race.compareBulletinSource') : item ? t('race.comparePlatform') : bulletin ? t('race.compareBulletinAvailable') : platform?.versionConflict ? t('race.comparePlatformVersionConflict') : (gazetteStatusLabel ?? t('race.compareNoPublicPlatform')),
      excerpt: release ? release.excerpt : item ?? bulletin?.text ?? '',
      available: Boolean(release || item || bulletin),
    };
  });
  const comparisonImageBody = comparisonImageRows.map(({ name, status, excerpt }) => (
    `${name}｜${status}${excerpt ? `：${excerpt}` : ''}`
  )).join('\n');
  const shareUrl = candidates.length >= 2
    ? buildCandidateComparisonShareUrl(
        window.location.origin,
        currentRaceId,
        candidates.map((candidate) => candidate.person_id),
      )
    : null;

  return (
    <div id={comparisonAnchorId} data-candidate-comparison className="archive-race-comparison scroll-mt-24">
      <SectionPanel
        title={t('race.compareTitle')}
        eyebrow={t('race.compareEyebrow')}
        action={shareUrl && !loading && !error ? (
          <ShareButton
            title={t('share.comparisonTitle', { race: raceTitle })}
            text={t('share.comparisonText', { candidates: candidateNames })}
            url={shareUrl}
            imageEyebrow={t('race.comparePlatform')}
            imageBody={comparisonImageBody}
            imageRows={comparisonImageRows}
            imageComparisonTitle={t('race.compareTitle')}
            imageComparisonContext={comparisonImageContext}
            imageFooter={imageFooter}
            imageAlt={t('share.comparisonPreviewAlt')}
            imageFileName="candidate-comparison.png"
          />
        ) : null}
      >
      {candidates.length < 2 ? (
        <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-300">{t('race.compareNeedTwo')}</p>
      ) : loading ? (
        <p className="text-sm text-slate-400">{t('race.compareLoading')}</p>
      ) : error ? (
        <div>
          <p role="alert" className="text-sm text-slate-300">{t('app.loadError')}</p>
          <button type="button" className="mt-3 border border-accent px-3 py-2 text-accent" onClick={onRetry}>{t('app.retry')}</button>
        </div>
      ) : (
        <div className="overflow-x-visible md:overflow-x-auto">
          {gazetteStatus !== 'ready' && <p role="status" className="mb-3 text-sm text-slate-400">
            {t(gazetteStatus === 'loading' ? 'race.compareGazetteLoadingNotice' : 'race.compareGazetteUnavailableNotice')}
          </p>}
          <div
            className="min-w-0 md:min-w-[var(--comparison-min-width)]"
            style={{ '--comparison-min-width': `${minWidth}px` } as CSSProperties}
          >
            <div className={`grid gap-1.5 pb-3 md:gap-4 md:pb-5 ${gridClass}`}>
              {candidates.map((candidate) => {
                const partyLabel = normalizePartyLabel(candidate.party ?? candidate.person_party);
                const previousPartyName = getPreviousPartyName(
                  profilesByPersonId.get(candidate.person_id)?.party_affiliations ?? [],
                  partyLabel,
                  candidate.election_year,
                );
                const theme = partyTheme[toPartyThemeKey(partyLabel)];
                return (
                  <header key={candidate.person_id} data-comparison-candidate className="archive-compare-card min-w-0 border-l-2 pl-1.5 md:pl-4" style={{ borderInlineStartColor: theme.accent }}>
                    <ArchivePortrait personId={candidate.person_id} name={candidate.person_name}/>
                    <div className="flex min-w-0 flex-col gap-2 md:flex-row md:items-start md:justify-between md:gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-500">{candidate.candidate_no ? `${t('race.number')} ${candidate.candidate_no}` : t('race.number')}</p>
                        <h3 className="mt-1 break-words font-display text-sm leading-tight text-white md:truncate md:text-2xl">{candidate.person_name}</h3>
                        <span className="theme-party-chip mt-1 inline-block max-w-full break-words border px-1 py-0.5 text-[11px] md:mt-2 md:px-2 md:py-1 md:text-xs" style={{ borderColor: theme.accent, color: theme.text }}>
                          {partyLabel}
                        </span>
                        {previousPartyName ? (
                          <p className="mt-1 truncate text-[11px] text-slate-500">
                            {t('race.previousParty')}: {previousPartyName}
                          </p>
                        ) : null}
                      </div>
                      <button type="button" onClick={() => onRemove(candidate.person_id)} className="min-h-11 shrink-0 self-start text-left text-xs text-slate-500 hover:text-rose-300 md:min-h-0 md:text-right">
                        {t('race.compareRemove')}
                      </button>
                    </div>
                    <Link to={personPath(candidate.person_id)} className="inline-flex min-h-11 items-center text-xs text-accent md:text-sm hover:text-white md:mt-3 md:min-h-0">
                      {t('race.compareOpenPerson')}
                    </Link>
                    <div><CandidateSpriteCreditLink personId={candidate.person_id}/></div>
                  </header>
                );
              })}
            </div>

            <ComparisonRow label={t('race.compareCurrentOffice')} candidates={candidates}>
              {(candidate) => {
                const profile = profilesByPersonId.get(candidate.person_id);
                return (
                  <div className="space-y-1 text-sm text-slate-200">
                    <p>{profile?.person.current_office_label ?? profile?.person.display_position_label ?? t('race.compareNoData')}</p>
                    <p className="text-slate-500">{profile?.person.region_name ?? profile?.person.district}</p>
                  </div>
                );
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.comparePlatform')} candidates={candidates}>
              {(candidate) => {
                const selection = platformByCandidateId.get(candidate.candidate_id);
                const release = selection?.release;
                if (release) return (
                  <div data-compare-release-gazette={release.kind} className="space-y-2 text-sm">
                    <a href={release.sourceUrl} target="_blank" rel="noreferrer" className="text-accent underline">
                      {t(release.kind === 'source' ? 'race.compareGazetteSourceOnly' : 'race.compareBulletinSource')}
                    </a>
                    {release.kind === 'summary' && <p className="text-slate-400">{t('race.compareReviewedGazetteSummary')}</p>}
                    {release.items.length > 0 && <TextList values={release.items} emptyLabel={t('race.compareNoData')} />}
                    {release.text && <details data-compare-bulletin-text className="text-sm leading-6 text-slate-200">
                      <summary className="cursor-pointer text-accent">{t(release.kind === 'text' ? 'race.compareBulletinText' : 'race.compareGazetteFullSourceText')}</summary>
                      <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{release.text}</p>
                    </details>}
                  </div>
                );
                const { items = [], bulletin, sourceUrl, versionConflict } = selection?.profile ?? {};
                if (bulletin) return (
                  <details data-compare-bulletin-text className="text-sm leading-6 text-slate-200">
                    <summary className="cursor-pointer text-accent">{t('race.compareBulletinText')}</summary>
                    <p className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{bulletin.text}</p>
                    <a href={bulletin.sourceUrl} target="_blank" rel="noreferrer" className="text-accent underline">{t('race.compareBulletinSource')}</a>
                  </details>
                );
                return <>
                  <TextList values={items} emptyLabel={versionConflict ? t('race.comparePlatformVersionConflict') : (gazetteStatusLabel ?? t('race.compareNoData'))} />
                  {items.length > 0 && sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="text-accent underline">{t('race.compareBulletinSource')}</a>}
                </>;
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.compareEducation')} candidates={candidates}>
              {(candidate) => {
                const profile = profilesByPersonId.get(candidate.person_id) ?? null;
                return <TextList values={uniqueValues([profile?.person.education, ...profileValues(profile, 'education')])} emptyLabel={t('race.compareNoData')} />;
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.compareExperience')} candidates={candidates}>
              {(candidate) => {
                const profile = profilesByPersonId.get(candidate.person_id) ?? null;
                return <TextList values={uniqueValues([profile?.person.experience, ...profileValues(profile, 'experience')], 6)} emptyLabel={t('race.compareNoData')} />;
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.compareHistory')} candidates={candidates}>
              {(candidate) => {
                const profile = profilesByPersonId.get(candidate.person_id);
                const history = profile?.candidate_records
                  .filter((record) => record.race_id !== currentRaceId)
                  .slice()
                  .sort((left, right) => (right.election_year ?? 0) - (left.election_year ?? 0))
                  .slice(0, 5) ?? [];
                if (history.length === 0) return <p className="text-sm text-slate-500">{t('race.compareNoData')}</p>;
                return (
                  <div className="divide-y divide-line/40 text-sm">
                    {history.map((record) => (
                      <div key={record.candidate_id} className="py-2 first:pt-0">
                        <p className="text-slate-200">{record.election_year ?? '—'} · {record.race_title}</p>
                        <p className="mt-1 text-xs text-slate-500">{translateElectionResult(record.election_result, t)}</p>
                      </div>
                    ))}
                  </div>
                );
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.compareCoverage')} candidates={candidates}>
              {(candidate) => {
                const profile = profilesByPersonId.get(candidate.person_id);
                const platform = platformByCandidateId.get(candidate.candidate_id);
                const statuses = [
                  [t('race.compareExperience'), profile?.experience_status === 'available'],
                  [
                    t('race.comparePlatform'),
                    Boolean(platform?.release || platform?.profile.items.length || platform?.profile.bulletin),
                  ],
                  [t('person.financeTitle'), Boolean(profile && profile.contribution_status !== 'todo')],
                  [t('person.legalTitle'), profile?.public_claims.some((claim) => claim.claim_type === 'legal_case')],
                ] as const;
                return (
                  <dl className="space-y-2 text-sm">
                    {statuses.map(([label, available]) => (
                      <div key={label} className="flex items-center justify-between gap-3">
                        <dt className="text-slate-400">{label}</dt>
                        <dd className={available ? 'text-signal' : 'text-slate-600'}>{available ? t('race.compareAvailable') : t('race.compareTodo')}</dd>
                      </div>
                    ))}
                  </dl>
                );
              }}
            </ComparisonRow>

            <ComparisonRow label={t('race.compareSources')} candidates={candidates}>
              {(candidate) => {
                const sources = profileSources(profilesByPersonId.get(candidate.person_id) ?? null);
                if (sources.length === 0) return <p className="text-sm text-slate-500">{t('race.compareNoData')}</p>;
                return (
                  <div className="space-y-2 text-sm">
                    {sources.map((source) => (
                      <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="block truncate text-accent hover:text-white">
                        {source.name}
                      </a>
                    ))}
                  </div>
                );
              }}
            </ComparisonRow>
          </div>
        </div>
      )}
      </SectionPanel>
    </div>
  );
}
