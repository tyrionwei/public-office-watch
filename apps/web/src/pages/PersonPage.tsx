import { Component, lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { CandidateSpriteCreditLink } from '../components/CandidateSpriteCreditLink';
import { CandidateLifecycle } from '../components/CandidateLifecycle';
import { AppShell } from '../components/AppShell';
import { HudStatCard } from '../components/HudStatCard';
import { PixelFrame } from '../components/PixelFrame';
import { PersonFeedbackPanel } from '../components/PersonFeedbackPanel';
import { PlatformFulfillmentList } from '../components/PlatformFulfillmentList';
import { LegalStatusHelp } from '../components/LegalStatusHelp';
import { LegalRecordSummary } from '../components/LegalRecordSummary';
import { JudicialEvidenceLinks } from '../components/JudicialEvidenceLinks';
import { SectionPanel } from '../components/SectionPanel';
import { readLegislativeProfileIds } from '../lib/legislativeProfiles';
import { LegislativeWorkPanel } from '../components/LegislativeWorkPanel';
import {
  pickDefaultCandidateSprite,
  pickPersonCandidateSprite,
  xiezhiMascotSprite,
} from '../data/defaultCharacterAssets';
import { isEffectiveCandidate, translateCandidateStatus, translateElectionResult } from '../data/electionI18n';
import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import { refreshConfiguredPublicDataProvider } from '../lib/publicDataProviderFactory';
import { legalCaseClassification, legalRecordPresentation } from '../lib/legalRecordPresentation';
import { sensitivePublicClaims } from '../lib/sensitivePublicClaims';
import { formatPublicBirthDate } from '../lib/publicBirthDate';
import { isOfficialProfileClaim, officialBirthDateValue } from '../lib/officialProfilePolicy';
import { useBirthDateDisplay } from '../lib/useBirthDateDisplay';
import { platformClaimsForCandidate } from '../lib/candidatePlatform';
import type { FeedbackSectionKey } from '../lib/personFeedback';
import { getCandidateElectionLabel, getPartyChangeAffiliations, getPersonDisplayPosition, normalizePartyLabel, toPartyThemeKey } from '../lib/personData';
import { educationProfileItems, experienceProfileItems } from '../lib/profileResume';
import { dataGuidancePath, peoplePath, personPath, propertyDisclosuresPath } from '../routes/routePaths';
import { partyTheme } from '../styles/partyThemes';
import type { PublicCandidate, PublicPersonClaim, PublicPersonFamilyLink, PublicPersonPartyAffiliation } from '../types/publicViews';

const ProfilePublicPropertyDisclosures = import.meta.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES === 'true'
  ? lazy(() => import('./PublicProfilePropertyDisclosures'))
  : null;


const genderLabels: Record<'male' | 'female' | 'unknown', TranslationKey> = {
  male: 'person.gender.male',
  female: 'person.gender.female',
  unknown: 'person.gender.unknown',
};

const partyRoleContextLabels: Record<PublicPersonPartyAffiliation['role_context'], TranslationKey> = {
  candidate: 'person.partyRole.candidate',
  officeholder: 'person.partyRole.officeholder',
  party_officer: 'person.partyRole.partyOfficer',
  self_declared: 'person.partyRole.selfDeclared',
  wiki_record: 'person.partyRole.wikiRecord',
  official_record: 'person.partyRole.officialRecord',
  other: 'person.partyRole.other',
};

const claimTypeLabels: Record<PublicPersonClaim['claim_type'], TranslationKey> = {
  name: 'person.claim.name',
  alias: 'person.claim.alias',
  gender: 'person.claim.gender',
  birth_date: 'person.claim.birthDate',
  party: 'person.claim.party',
  party_affiliation: 'person.claim.partyAffiliation',
  position: 'person.claim.position',
  office: 'person.claim.office',
  candidacy: 'person.claim.candidacy',
  district: 'person.claim.district',
  education: 'person.claim.education',
  experience: 'person.claim.experience',
  platform: 'person.claim.platform',
  finance_summary: 'person.claim.finance',
  legal_case: 'person.claim.legal',
  family_relation: 'person.claim.family',
  media: 'person.claim.media',
  external_id: 'person.claim.externalId',
  other: 'person.claim.other',
};

function formatUpdatedAt(value: string | null | undefined, locale: string, fallback: string) {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

type SourceRecord = {
  source_name: string | null;
  source_url: string | null;
};

function collectProfileSources(fallbackName: string, ...groups: SourceRecord[][]) {
  const sources = new Map<string, { name: string; url: string }>();
  groups.flat().forEach((record) => {
    if (!record.source_url) return;
    const name = record.source_name?.trim() || fallbackName;
    const url = record.source_url.trim();
    if (!url || sources.has(url)) return;
    sources.set(url, { name, url });
  });
  return Array.from(sources.values());
}

function claimJsonString(claim: PublicPersonClaim, key: string) {
  const value = claim.claim_json[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function claimElectionRaceId(claim: PublicPersonClaim) {
  const electionContext = claim.claim_json.electionContext;
  if (!electionContext || typeof electionContext !== 'object' || Array.isArray(electionContext)) return null;
  const raceId = (electionContext as Record<string, unknown>).raceId;
  return typeof raceId === 'string' && raceId.trim() ? raceId.trim() : null;
}

function formatVoteCount(value: number | null, locale: string) {
  return value === null ? null : value.toLocaleString(locale);
}

function formatVoteRate(value: number | null) {
  if (value === null) return null;
  const percentage = value > 1 ? value : value * 100;
  return percentage.toFixed(2).replace(/\.00$/, '') + '%';
}

function candidateDetailRows(
  candidate: PublicCandidate,
  t: ReturnType<typeof useI18n>['t'],
  locale: string,
  replacementElected: boolean,
) {
  const rows: Array<[string, string, string?]> = [];
  const qualificationRejected = !isEffectiveCandidate(candidate);
  const voteCount = qualificationRejected ? null : formatVoteCount(candidate.vote_count, locale);
  const voteRate = qualificationRejected ? null : formatVoteRate(candidate.vote_rate);

  if (candidate.region_name) rows.push([t('person.region'), candidate.region_name]);
  rows.push([t('person.party'), normalizePartyLabel(candidate.party)]);
  if (!qualificationRejected && (candidate.election_result === 'elected' || candidate.election_result === 'not_elected')) {
    rows.push([
      t('person.electionResult'),
      translateElectionResult(candidate.election_result, t),
      candidate.election_result === 'elected'
        ? 'border border-emerald-400/50 bg-emerald-400/10 px-2 py-0.5 font-semibold text-emerald-200'
        : 'border border-rose-400/45 bg-rose-400/10 px-2 py-0.5 font-semibold text-rose-200',
    ]);
  }
  if (replacementElected) {
    rows.push([t('person.laterElectionStatus'), t('person.replacementElected')]);
  }
  if (candidate.candidate_no !== null) rows.push([t('race.number'), String(candidate.candidate_no)]);
  if (voteCount) rows.push([t('race.votes'), voteCount]);
  if (voteRate) rows.push([t('race.voteRate'), voteRate]);
  return rows;
}

type DataStateKind = 'notApplicable' | 'uncollected' | 'noPublicData' | 'pending' | 'loadError';

const dataStateLabelKeys: Record<DataStateKind, TranslationKey> = {
  notApplicable: 'person.dataState.notApplicable',
  uncollected: 'person.dataState.uncollected',
  noPublicData: 'person.dataState.noPublicData',
  pending: 'person.dataState.pending',
  loadError: 'person.dataState.loadError',
};

const dataStateStyles: Record<DataStateKind, string> = {
  notApplicable: 'border-slate-500/45 bg-slate-500/8 text-slate-300',
  uncollected: 'border-amber-300/40 bg-amber-300/8 text-amber-100',
  noPublicData: 'border-cyan-300/40 bg-cyan-300/8 text-cyan-100',
  pending: 'border-violet-300/45 bg-violet-300/10 text-violet-100',
  loadError: 'border-rose-300/55 bg-rose-400/10 text-rose-100',
};

function DataStateNotice({ kind, children }: { kind: DataStateKind; children: string }) {
  const { t } = useI18n();
  return (
    <div
      data-data-state={kind}
      role={kind === 'loadError' ? 'alert' : undefined}
      className={`pixel-corners border px-4 py-4 text-sm ${dataStateStyles[kind]}`}
    >
      <span className="mr-2 inline-block border border-current/40 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.18em]">
        {t(dataStateLabelKeys[kind])}
      </span>
      <span className="leading-6">{children}</span>
    </div>
  );
}

function latestUpdatedValue(values: Array<string | null | undefined>) {
  let latestValue: string | null = null;
  let latestTime = Number.NEGATIVE_INFINITY;
  values.forEach((value) => {
    if (!value) return;
    const time = new Date(value).getTime();
    if (Number.isNaN(time) || time <= latestTime) return;
    latestTime = time;
    latestValue = value;
  });
  return latestValue;
}

const sensitiveStatusLabelKeys: Record<string, TranslationKey> = {
  criminal_judgment_final: 'person.source.status.finalJudgment',
  historical_criminal_judgment_final: 'person.source.status.finalJudgment',
  criminal_judgment_non_final: 'person.source.status.nonFinalJudgment',
  criminal_judgment_first_instance: 'person.source.status.nonFinalJudgment',
  criminal_judgment_appellate_non_final: 'person.source.status.nonFinalJudgment',
  criminal_judgment: 'person.source.status.judgment',
  election_recount_pending: 'person.source.status.recountPending',
  legal_record_unspecified: 'person.source.status.unspecifiedLegal',
};

function sensitiveClaimStatusKey(claim: PublicPersonClaim): TranslationKey {
  if (claim.claim_type === 'family_relation') return 'person.source.status.verifiedPublic';
  const caseStage = claimJsonString(claim, 'caseStage');
  if (!caseStage) return 'person.source.status.verifiedPublic';
  return sensitiveStatusLabelKeys[caseStage] ?? 'person.source.status.verifiedPublic';
}


function visibleProfileClaims(claims: PublicPersonClaim[]) {
  const seen = new Set<string>();
  const sectionClaimTypes: PublicPersonClaim['claim_type'][] = [
    'alias',
    'gender',
    'birth_date',
    'party',
    'party_affiliation',
    'position',
    'office',
    'candidacy',
    'district',
    'education',
    'experience',
    'platform',
    'finance_summary',
    'legal_case',
    'family_relation',
  ];

  return claims
    .filter((claim) => !['name', 'external_id', ...sectionClaimTypes].includes(claim.claim_type))
    .filter((claim) => Boolean(claim.claim_value?.trim()))
    .filter((claim) => {
      const key = `${claim.claim_type}:${claim.claim_value}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

function claimsByType(claims: PublicPersonClaim[], claimType: PublicPersonClaim['claim_type']) {
  return claims.filter((claim) => claim.claim_type === claimType);
}

function ClaimCard({
  claim,
  familyLink,
  correctionSection,
  onRequestCorrection,
}: {
  claim: PublicPersonClaim;
  familyLink?: PublicPersonFamilyLink;
  correctionSection?: Extract<FeedbackSectionKey, 'finance' | 'legal' | 'family'>;
  onRequestCorrection?: (section: FeedbackSectionKey) => void;
}) {
  const { language, t } = useI18n();
  const showSourceDetails = Boolean(correctionSection);
  const legal = correctionSection === 'legal' ? legalRecordPresentation(claim.claim_value, claim.claim_json, { claimId: claim.claim_id, personId: claim.person_id, sourceUrl: claim.source_url }) : null;
  const classification = legal ? legalCaseClassification(claim.claim_json, legal) : null;
  const documentStatus = classification
    ? t(`person.legal.status.${classification.status}`)
    : t(sensitiveClaimStatusKey(claim));

  return (
    <article className="pixel-corners border border-line/70 bg-bg/35 p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">
        {t(claimTypeLabels[claim.claim_type])}
      </p>
      {legal ? (
        <LegalRecordSummary legal={legal} classification={classification} documentStatus={documentStatus} />
      ) : <h3 className="mt-2 text-sm font-semibold text-white">{claim.claim_value ?? t('person.noContent')}</h3>}
      {familyLink ? (
        <Link to={personPath(familyLink.relative_person_id)} className="mt-3 inline-block text-sm text-accent underline hover:text-white">
          {t('person.family.viewPerson')}{familyLink.relative_name}
        </Link>
      ) : null}
      {legal ? (
        <details className="mt-4 border-t border-line/60 pt-3">
          <summary className="cursor-pointer text-xs text-accent">{t('person.legal.details')}</summary>
          {!(legal.requiresMixed && !legal.scopedHistoricalResult) && (!legal.showNarrative || legal.narrative !== (claim.claim_value?.trim() ?? '')) ? <p className="mt-3 text-sm leading-6 text-slate-300">{claim.claim_value}</p> : null}
          <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
            <div><dt className="text-slate-500">{t('person.source.name')}</dt><dd className="mt-1 text-slate-200">{claim.source_name || t('person.publicSource')}</dd></div>
            <div><dt className="text-slate-500">{t('person.source.date')}</dt><dd className="mt-1 text-slate-200">{formatUpdatedAt(claim.observed_at, language, t('person.source.notRecorded'))}</dd></div>
            <div><dt className="text-slate-500">{t('person.source.documentStatus')}</dt><dd className="mt-1 text-slate-200">{documentStatus}</dd></div>
            <div><dt className="text-slate-500">{t('person.source.organizedAt')}</dt><dd className="mt-1 text-slate-200">{formatUpdatedAt(claim.updated_at, language, t('person.source.notRecorded'))}</dd></div>
          </dl>
        </details>
      ) : null}
      {showSourceDetails ? (
        <div data-sensitive-source className="mt-4 border-t border-line/60 pt-4">
          {legal&&!(legal.requiresMixed&&!legal.scopedHistoricalResult)?<JudicialEvidenceLinks claimJson={claim.claim_json} primary={claim.source_url} english={language==='en'}/>:null}
          {!legal ? <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">{t('person.source.name')}</dt>
              <dd className="mt-1 text-slate-200">{claim.source_name?.trim() || t('person.publicSource')}</dd>
            </div>
            <div>
              <dt className="text-slate-500">{t('person.source.date')}</dt>
              <dd className="mt-1 text-slate-200">{formatUpdatedAt(claim.observed_at, language, t('person.source.notRecorded'))}</dd>
            </div>
            <div>
              <dt className="text-slate-500">{t('person.source.documentStatus')}</dt>
              <dd className="mt-1 text-slate-200">{documentStatus}</dd>
            </div>
            <div>
              <dt className="text-slate-500">{t('person.source.organizedAt')}</dt>
              <dd className="mt-1 text-slate-200">{formatUpdatedAt(claim.updated_at, language, t('person.source.notRecorded'))}</dd>
            </div>
          </dl> : null}
          <div className="flex flex-wrap items-center gap-3">
            {claim.source_url ? (
              <a href={claim.source_url} target="_blank" rel="noreferrer" className="text-xs text-accent hover:text-white">
                {t('person.source.originalLink')} ↗
              </a>
            ) : (
              <span className="text-xs text-slate-500">{t('person.source.noOriginalLink')}</span>
            )}
            {correctionSection && onRequestCorrection ? (
              <button
                type="button"
                onClick={() => onRequestCorrection(correctionSection)}
                className="text-xs text-signal hover:text-white"
              >
                {t('person.source.requestCorrection')} →
              </button>
            ) : null}
          </div>
        </div>
      ) : claim.source_url ? (
        <a href={claim.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-xs text-accent hover:text-white">
          {claim.source_name?.trim() || t('person.publicSource')} ↗
        </a>
      ) : null}
    </article>
  );
}

function PartyAffiliationList({ affiliations, currentParty }: { affiliations: PublicPersonPartyAffiliation[]; currentParty: string | null }) {
  const { t } = useI18n();

  if (affiliations.length === 0) {
    return <DataStateNotice kind="uncollected">{t('person.affiliation.empty')}</DataStateNotice>;
  }

  const normalizedCurrentParty = currentParty ? normalizePartyLabel(currentParty) : null;
  const inferredCurrentAffiliationId = affiliations.some((affiliation) => affiliation.is_current)
    ? null
    : affiliations.find((affiliation) => normalizePartyLabel(affiliation.party_name) === normalizedCurrentParty)?.affiliation_id ?? null;
  const isCurrentAffiliation = (affiliation: PublicPersonPartyAffiliation) => (
    affiliation.is_current || affiliation.affiliation_id === inferredCurrentAffiliationId
  );

  return (
    <div className="pixel-corners divide-y divide-line/60 border border-line/70 bg-bg/35">
      {affiliations.map((affiliation) => (
        <article key={affiliation.affiliation_id} className="px-3 py-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
                {isCurrentAffiliation(affiliation) ? t('person.affiliation.current') : t('person.affiliation.past')}
              </p>
              <h4 className="mt-1 text-sm font-semibold text-white">{normalizePartyLabel(affiliation.party_name)}</h4>
            </div>
            <span className={isCurrentAffiliation(affiliation) ? 'text-[10px] text-signal' : 'text-[10px] text-slate-400'}>
              {isCurrentAffiliation(affiliation) ? t('person.affiliation.belongs') : t('person.affiliation.formerly')}
            </span>
          </div>
          <p className="mt-2 text-xs leading-5 text-slate-400">
            {[
              affiliation.observed_date ?? affiliation.observed_year,
              t(partyRoleContextLabels[affiliation.role_context]),
            ].filter(Boolean).join(' · ')}
          </p>
        </article>
      ))}
    </div>
  );
}

function PartyOfficeList({ affiliations }: { affiliations: PublicPersonPartyAffiliation[] }) {
  const { t } = useI18n();

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {affiliations.map((affiliation) => (
        <article key={affiliation.affiliation_id} className="pixel-corners border border-accent/45 bg-accent/5 p-4">
          <p className="text-xs uppercase tracking-[0.2em] text-accent">{affiliation.organization_unit ?? normalizePartyLabel(affiliation.party_name)}</p>
          <h3 className="mt-2 text-base font-semibold text-white">{affiliation.role_title ?? t('person.partyOffice')}</h3>
          <p className="mt-2 text-sm text-slate-300">{normalizePartyLabel(affiliation.party_name)}</p>
          {affiliation.start_date ? (
            <p className="mt-3 text-xs text-slate-500">{t('person.affiliation.start')} {affiliation.start_date}</p>
          ) : affiliation.observed_date ? (
            <p className="mt-3 text-xs text-slate-500">{t('person.affiliation.observed')} {affiliation.observed_date}</p>
          ) : null}
        </article>
      ))}
    </div>
  );
}

function ClaimFailureNotice({ claim, onRetry }: { claim: PublicPersonClaim; onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div role="alert" data-claim-load-error className="pixel-corners border border-rose-300/55 bg-rose-400/10 p-4 text-sm text-rose-100">
      <p>{t('person.claimLoadError')}</p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {claim.source_url ? (
          <a href={claim.source_url} target="_blank" rel="noreferrer" className="text-xs text-accent hover:text-white">
            {claim.source_name?.trim() || t('person.publicSource')} ↗
          </a>
        ) : null}
        <button type="button" onClick={onRetry} className="text-xs text-signal hover:text-white">
          {t('person.claimRetry')}
        </button>
      </div>
    </div>
  );
}

type ClaimBoundaryProps = { claim: PublicPersonClaim; onRetry: () => void; children: ReactNode };

class ClaimBoundary extends Component<ClaimBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    if (import.meta.env.DEV) console.warn('Failed to render person claim', error);
  }

  render() {
    const { claim, onRetry, children } = this.props;
    if (this.state.failed || claim.claim_json?.__publishedMalformedClaimJson === true) {
      return <ClaimFailureNotice claim={claim} onRetry={onRetry} />;
    }
    return children;
  }
}

function ClaimGrid({
  claims,
  familyLinks = [],
  correctionSection,
  onRequestCorrection,
  onRetry,
}: {
  claims: PublicPersonClaim[];
  familyLinks?: PublicPersonFamilyLink[];
  correctionSection: Extract<FeedbackSectionKey, 'finance' | 'legal' | 'family'>;
  onRequestCorrection: (section: FeedbackSectionKey) => void;
  onRetry: () => void;
}) {
  return (
    <div className="grid gap-3">
      {claims.map((claim) => (
        <ClaimBoundary key={claim.claim_id} claim={claim} onRetry={onRetry}>
          <ClaimCard
            claim={claim}
            familyLink={correctionSection === 'family' ? familyLinks.find((link) =>
              link.claim_id === claim.claim_id && link.person_id === claim.person_id
              && link.relative_person_id !== claim.person_id && Boolean(link.relative_person_id.trim())
              && Boolean(link.relative_name.trim())) : undefined}
            correctionSection={correctionSection}
            onRequestCorrection={onRequestCorrection}
          />
        </ClaimBoundary>
      ))}
    </div>
  );
}

function PlatformClaimCard({
  claim,
  personName,
  viewedPersonId,
}: {
  claim: PublicPersonClaim;
  personName: string;
  viewedPersonId: string;
}) {
  const { t } = useI18n();

  return (
    <article className="pixel-corners border border-line/70 bg-bg/35 p-4">
      <PlatformFulfillmentList claim={claim} viewedPersonId={viewedPersonId} title={t('person.publicPlatform')} shareContext={{ personId: claim.person_id, personName }} />
      {claim.source_url ? (
        <a href={claim.source_url} target="_blank" rel="noreferrer" className="mt-3 block truncate text-xs text-accent hover:text-white">
          {claim.source_name?.trim() || t('person.publicSource')}
        </a>
      ) : null}
    </article>
  );
}

const mobileProfileQuery = '(max-width: 767px)';
function subscribeProfileViewport(onChange: () => void) {
  const query = window.matchMedia(mobileProfileQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
function mobileProfileViewport() { return window.matchMedia(mobileProfileQuery).matches; }
const profileJumpClass = 'inline-flex min-h-11 items-center rounded border border-line px-3 text-sm font-semibold text-accent hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent';

export function PersonPage() {
  const { language, t } = useI18n();
  const birthDateYearOnly = useBirthDateDisplay();
  const { personId } = useParams();
  const { hash, key: locationKey } = useLocation();
  const safePersonId = personId ?? '';
  const [loadedPersonId, setLoadedPersonId] = useState<string | null>(null);
  const [failedPersonId, setFailedPersonId] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const [feedbackRequest, setFeedbackRequest] = useState<{ section: FeedbackSectionKey; version: number } | null>(null);
  const loading = loadedPersonId !== safePersonId;
  const compact = useSyncExternalStore(subscribeProfileViewport, mobileProfileViewport, () => false);
  const [legislatorId, setLegislatorId] = useState('');
  const [filing, setFiling] = useState<{ personId: string; year: number; id: string } | null>(null);
  const [portraitFailure, setPortraitFailure] = useState<{ id: string; src: string } | null>(null);
  useEffect(() => {
    if (!safePersonId || loading) return;
    let active = true;
    readLegislativeProfileIds().then((ids) => {
      if (active) setLegislatorId(ids.has(safePersonId) ? safePersonId : '');
    }).catch(() => { if (active) setLegislatorId(''); });
    return () => { active = false; };
  }, [safePersonId, loading]);
  const [familyLinkResult, setFamilyLinkResult] = useState<{
    personId: string; links: PublicPersonFamilyLink[]; failed: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setFailedPersonId(null);

    if (!safePersonId) {
      setLoadedPersonId(safePersonId);
      return () => {
        active = false;
      };
    }

    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPersonProfiles([safePersonId], retryVersion > 0))
      .catch((error: unknown) => {
        if (!active) return;
        setFailedPersonId(safePersonId);
        if (import.meta.env.DEV) console.warn('Failed to load person profile', error);
      })
      .finally(() => {
        if (active) setLoadedPersonId(safePersonId);
      });

    return () => {
      active = false;
    };
  }, [safePersonId, retryVersion]);

  useEffect(() => {
    if (loading || !safePersonId || failedPersonId === safePersonId) return;
    let active = true;
    setFamilyLinkResult(null);
    void publicDataProvider.loadPersonFamilyLinks([safePersonId])
      .then((links) => {
        if (active) setFamilyLinkResult({ personId: safePersonId, links, failed: false });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setFamilyLinkResult({ personId: safePersonId, links: [], failed: true });
        if (import.meta.env.DEV) console.warn('Failed to load person family links', error);
      });
    return () => { active = false; };
  }, [loading, safePersonId, failedPersonId, retryVersion]);

  const familyLinks = familyLinkResult?.personId === safePersonId ? familyLinkResult.links : [];
  const familyLinksFailed = familyLinkResult?.personId === safePersonId && familyLinkResult.failed;
  const profile = loading ? null : publicDataProvider.getPersonProfile(safePersonId);
  const person = profile?.person ?? null;
  const feedbackPersonId = person?.person_id;
  useEffect(() => {
    if (!feedbackPersonId || hash !== '#person-feedback') return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById('person-feedback');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [feedbackPersonId, hash, locationKey]);
  const partyOffices = profile?.party_affiliations.filter((affiliation) => affiliation.role_context === 'party_officer' && affiliation.is_current) ?? [];
  const partyAffiliations = profile ? getPartyChangeAffiliations(profile.party_affiliations, person?.party) : [];
  const theme = partyTheme[toPartyThemeKey(person?.party)];
  const publicClaims = profile ? visibleProfileClaims(profile.public_claims) : [];
  const birthDateClaim = profile ? claimsByType(profile.public_claims, 'birth_date').find(isOfficialProfileClaim) ?? null : null;
  const officialBirthDate = officialBirthDateValue(birthDateClaim);
  const displayedBirthDate = formatPublicBirthDate(officialBirthDate, birthDateYearOnly);
  const primaryPhotoUrl = person?.primary_photo_thumbnail_url ?? person?.primary_photo_url ?? null;
  const personSprite = person ? pickPersonCandidateSprite(person.person_id) : null;
  const portraitSrc = person
    ? personSprite ?? primaryPhotoUrl ?? pickDefaultCandidateSprite(person.name, person.gender, officialBirthDate)
    : xiezhiMascotSprite;
  const portraitFailed = portraitFailure?.id === safePersonId && portraitFailure?.src === portraitSrc;
  const filingPath = filing?.personId === safePersonId
    ? propertyDisclosuresPath() + '?' + new URLSearchParams({ year: String(filing.year), filing: filing.id })
    : null;
  const usesMascotFallback = Boolean(person && !primaryPhotoUrl && portraitSrc === xiezhiMascotSprite);
  const usesDemographicFallback = Boolean(person && !personSprite && !primaryPhotoUrl && portraitSrc !== xiezhiMascotSprite);
  const portraitFallbackLabel = usesMascotFallback
    ? t('person.mascotFallbackLabel')
    : usesDemographicFallback ? t('person.demographicFallbackLabel') : null;
  const portraitFallbackDescription = usesMascotFallback
    ? t('person.mascotFallbackDescription')
    : usesDemographicFallback ? t('person.demographicFallbackDescription') : null;
  const financeClaims = profile ? claimsByType(profile.public_claims, 'finance_summary') : [];
  const rawLegalClaims = profile ? claimsByType(profile.public_claims, 'legal_case') : [];
  const rawFamilyClaims = profile ? claimsByType(profile.public_claims, 'family_relation') : [];
  const legalClaims = sensitivePublicClaims(rawLegalClaims);
  const familyClaims = sensitivePublicClaims(rawFamilyClaims);
  const displayPosition = person ? getPersonDisplayPosition(person) : t('person.publicRecord');
  const profilePosition = person ? getPersonDisplayPosition(person, t('person.toBeAdded')) : t('person.toBeAdded');
  const profilePositionLabel = person?.current_office_label
    ? t('person.currentPosition')
    : person?.upcoming_candidate_label || person?.status === 'candidate'
      ? t('person.candidacyPosition')
      : t('person.publicIdentity');
  const educationItems = person ? educationProfileItems(person.education) : [];
  const experienceItems = person ? experienceProfileItems(person.experience, displayPosition) : [];
  const profileSources = profile && person
    ? collectProfileSources(
        t('person.publicSource'),
        [{ source_name: person.photo_source_name, source_url: person.photo_source_url }],
        profile.candidate_records,
        profile.party_affiliations,
        profile.public_claims,
      )
    : [];
  const identityRecords = profile
    ? profile.identity_records.filter((identity, index, records) => {
        const key = [identity.position, identity.role_label, identity.party, identity.district, identity.status_label].join(':');
        return records.findIndex((record) => (
          [record.position, record.role_label, record.party, record.district, record.status_label].join(':') === key
        )) === index;
      })
    : [];
  const basicFacts: Array<[string, string]> = person
    ? [
        person.alias ? [t('person.alias'), person.alias] : null,
        person.gender && person.gender !== 'unknown' ? [t('person.gender'), t(genderLabels[person.gender])] : null,
        [t(birthDateYearOnly || /^\d{4}$/u.test(officialBirthDate ?? '') ? 'person.birthYear' : 'person.birthDate'), displayedBirthDate ?? t('person.officialProfilePending')],
        [profilePositionLabel, profilePosition],
        person.region_name || person.district ? [t('person.location'), person.region_name ?? person.district ?? ''] : null,
      ].filter((fact): fact is [string, string] => fact !== null)
    : [];
  const visibleProfileSources = profileSources.slice(0, 12);
  const latestProfileUpdate = profile && person
    ? latestUpdatedValue([
        person.updated_at,
        ...profile.candidate_records.flatMap((candidate) => [candidate.candidate_updated_at, candidate.status_updated_at]),
        ...profile.party_affiliations.map((affiliation) => affiliation.updated_at),
        ...profile.public_claims.map((claim) => claim.updated_at),
      ])
    : null;

  function handleRetry() {
    setLoadedPersonId(null);
    setRetryVersion((version) => version + 1);
  }
  function handleRequestCorrection(section: FeedbackSectionKey) {
    setFeedbackRequest((current) => ({ section, version: (current?.version ?? 0) + 1 }));
  }

  return (
    <AppShell feedbackPersonId={feedbackPersonId}>
      <PixelFrame
        className="archive-profile-frame"
        title={t('person.frameTitle')}
        action={
          <Link to={peoplePath()} className="text-[11px] uppercase tracking-[0.22em] text-accent hover:text-white">
            {t('person.back')}
          </Link>
        }
      >
        {person && profile ? (
          <div className="flex flex-col gap-4">
            <section data-person-profile-hero className="archive-profile-hero grid grid-cols-[80px_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
              <figure className="space-y-1 md:row-span-2">
                <div className="pixel-corners relative flex min-h-[82px] items-end justify-center border border-line/70 bg-bg/40 p-2 sm:min-h-[156px] sm:p-3 lg:min-h-[220px] lg:p-4">
                  {portraitFailed ? (
                    <svg data-person-portrait-fallback aria-hidden="true" focusable="false" viewBox="0 0 24 24" className="m-auto size-12 fill-current text-slate-400">
                      <path d="M9 4h6v2h2v6h-2v2H9v-2H7V6h2zm-4 15v-3h14v3h2v2H3v-2z" />
                    </svg>
                  ) : <img
                    key={safePersonId + portraitSrc}
                    src={portraitSrc}
                    onError={() => setPortraitFailure({ id: safePersonId, src: portraitSrc })}
                    alt={personSprite || primaryPhotoUrl ? person.name : portraitFallbackLabel ?? ''}
                    className="max-h-[78px] w-auto object-contain object-bottom [image-rendering:pixelated] sm:max-h-[134px] lg:max-h-[190px]"
                  />}
                  {!portraitFailed && portraitFallbackLabel ? (
                    <span className="absolute left-2 top-2 border border-accent/50 bg-panel/90 px-2 py-1 text-[10px] text-accent">
                      {portraitFallbackLabel}
                    </span>
                  ) : null}
                </div>
                {personSprite ? <figcaption><CandidateSpriteCreditLink personId={person.person_id} /></figcaption> : null}
                {!portraitFailed && portraitFallbackDescription ? (
                  <figcaption className="text-xs leading-5 text-slate-400">
                    {portraitFallbackDescription}
                  </figcaption>
                ) : null}
              </figure>

              <div className="min-w-0 self-center">
                {person.role_label.trim() !== displayPosition.trim() ? <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{person.role_label}</p> : null}
                <h1 className="mt-2 break-words font-display text-3xl text-white sm:text-4xl">{person.name}</h1>
                <p className="mt-3 text-sm leading-6 text-slate-300">{displayPosition}</p>
              </div>
              <dl data-person-meta className="col-span-2 grid min-w-0 grid-cols-2 gap-2 max-md:[&>div]:p-2.5 md:col-start-2 md:col-span-1 md:gap-3 xl:grid-cols-4">
                  <HudStatCard
                    label={t('person.party')}
                    value={
                      <span
                        className="theme-party-chip pixel-corners inline-block border px-2 py-1 text-sm"
                        style={{ borderColor: theme.accent, backgroundColor: `${theme.primary}33`, color: theme.text }}
                      >
                        {normalizePartyLabel(person.party)}
                      </span>
                    }
                  />
                  <HudStatCard label={t('person.region')} value={person.region_name ?? person.district ?? t('person.unspecified')} />
                  <HudStatCard label={t('person.status')} value={<span className={person.status === 'current' ? 'text-signal' : 'text-white'}>{t(person.status === 'current' ? 'people.status.current' : person.status === 'candidate' ? 'people.status.candidate' : person.status === 'former' ? 'people.status.former' : 'people.status.other')}</span>} />
                  <HudStatCard label={t('person.updated')} value={formatUpdatedAt(latestProfileUpdate, language, t('person.awaitingSync'))} />
              </dl>
            </section>

            {(legislatorId === safePersonId || profile.candidate_records.length > 0 || filingPath || legalClaims.length > 0) && (
              <nav aria-label={language === 'en' ? 'On this profile' : '人物資料捷徑'} className="archive-profile-nav flex flex-wrap gap-2">
                {legislatorId === safePersonId && <a className={profileJumpClass} href="#legislative-work">{language === 'en' ? 'Legislative work' : '立院工作'}</a>}
                {profile.candidate_records.length > 0 && <a className={profileJumpClass} href="#candidacies">{language === 'en' ? 'Elections & platforms' : '參選與政見'}</a>}
                {filingPath && <Link className={profileJumpClass} to={filingPath}>{language === 'en' ? 'Asset disclosures' : '財產申報'}</Link>}
                {legalClaims.length > 0 && <a className={profileJumpClass} href="#judicial-records">{language === 'en' ? 'Judicial records' : '司法紀錄'}</a>}
              </nav>
            )}

            <section className="pixel-corners border border-line/70 bg-panel/55">
              <details key={safePersonId} open={!compact} data-person-basics>
                <summary className="min-h-11 cursor-pointer px-4 py-3 text-accent marker:text-accent sm:px-5">
                  <h3 className="inline font-display text-base text-white sm:text-xl">{t('person.basicTitle')}</h3>
                  <span className="ms-2 text-xs text-slate-400">{t('person.affiliationsTitle')}</span>
                </summary>
                <div className="px-4 pb-4 sm:px-5">
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
                <dl className="grid content-start gap-3 sm:grid-cols-2">
                  {basicFacts.map(([label, value]) => (
                    <div key={label} className="pixel-corners border border-line/70 bg-bg/35 p-3">
                      <dt className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</dt>
                      <dd className="mt-2 text-sm text-white">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('person.affiliationsEyebrow')}</p>
                  <h3 className="mb-3 mt-1 text-sm font-semibold text-white">{t('person.affiliationsTitle')}</h3>
                  <PartyAffiliationList affiliations={partyAffiliations} currentParty={person.party} />
                </div>
              </div>
                </div>
              </details>
            </section>

            {identityRecords.length > 1 ? (
              <SectionPanel title={t('person.identitiesTitle')} eyebrow={t('person.identitiesEyebrow')}>
                <div className="grid gap-3 md:grid-cols-2">
                  {identityRecords.map((identity) => (
                    <article key={identity.person_id} className="pixel-corners border border-line/70 bg-bg/35 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{identity.status_label}</p>
                      <h3 className="mt-2 font-display text-lg text-white">{identity.position ?? identity.role_label}</h3>
                      <p className="mt-2 text-sm text-slate-400">
                        {[normalizePartyLabel(identity.party), identity.district].filter(Boolean).join(' · ') || t('person.publicRecord')}
                      </p>
                    </article>
                  ))}
                </div>
              </SectionPanel>
            ) : null}

            <div id="legislative-work" tabIndex={-1} className="scroll-mt-4 empty:hidden"><LegislativeWorkPanel key={safePersonId} personId={safePersonId} /></div>

            <div id="candidacies" tabIndex={-1} className="scroll-mt-4">
            <SectionPanel title={t('person.candidaciesTitle')} eyebrow={t('person.candidaciesEyebrow')}>
              {profile.candidate_records.length > 0 ? (
                <div className="archive-candidacy-grid grid gap-3">
                  {profile.candidate_records.map((candidate) => {
                    const candidatePlatforms = platformClaimsForCandidate(
                      profile.public_claims, candidate.candidate_id, candidate.race_id,
                    );
                    const replacementElected = profile.public_claims.some((claim) => (
                      claim.claim_type === 'office'
                      && (
                        claim.candidate_id === candidate.candidate_id
                        || claimElectionRaceId(claim) === candidate.race_id
                      )
                      && claim.claim_json.event === 'succession'
                    ));
                    return (
                    <article
                      key={candidate.candidate_id}
                      className="pixel-corners flex h-full flex-col border border-line/70 bg-bg/35 p-4"
                      data-candidacy-card
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{getCandidateElectionLabel(candidate)}</p>
                          <h3 className="mt-2 font-display text-lg text-white">{candidate.race_title}</h3>
                        </div>
                        <span className="theme-candidacy-status text-xs text-signal">
                          {t('person.candidacyStatusValue', { status: translateCandidateStatus(candidate, t) })}
                        </span>
                      </div>
                      <dl className="mt-3 space-y-2 text-sm">
                        {candidateDetailRows(candidate, t, language, replacementElected).map(([label, value, valueClass]) => (
                          <div key={label} className="flex justify-between gap-3">
                            <dt className="text-slate-500">{label}</dt>
                            <dd className={`text-right ${valueClass ?? 'text-slate-200'}`}>{value}</dd>
                          </div>
                        ))}
                      </dl>
                      {(candidate.election_year ?? 0) >= 2026 ? <CandidateLifecycle candidateId={candidate.candidate_id} registered={candidate.candidacy_status === 'registered'} /> : null}
                      <div className="mt-auto pt-4" data-candidacy-platform>
                        {candidatePlatforms.length > 0 ? (
                          <div className="border-t border-line/60 pt-4">
                            <p className="mb-3 text-xs uppercase tracking-[0.2em] text-slate-500">{t('person.platformTitle')}</p>
                            <div className="grid gap-3">
                              {candidatePlatforms.map((claim) => (
                                <ClaimBoundary key={claim.claim_id} claim={claim} onRetry={handleRetry}>
                                  <PlatformClaimCard claim={claim} personName={person.name} viewedPersonId={safePersonId} />
                                </ClaimBoundary>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <DataStateNotice kind="uncollected">{t('person.platform.empty')}</DataStateNotice>
                        )}
                      </div>
                    </article>
                    );
                  })}
                </div>
              ) : (
                <DataStateNotice kind="uncollected">{t('person.noCandidacies')}</DataStateNotice>
              )}
            </SectionPanel>
            </div>

            {partyOffices.length > 0 ? (
              <SectionPanel title={t('person.partyOfficesTitle')} eyebrow={t('person.partyOfficesEyebrow')}>
                <PartyOfficeList affiliations={partyOffices} />
              </SectionPanel>
            ) : null}

            <div data-person-mobile-resume className="order-2 md:order-none">
              <SectionPanel title={t('person.resumeTitle')} eyebrow={t('person.resumeEyebrow')}>
                <div className="grid gap-4 lg:grid-cols-2">
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-white">{t('person.education')}</h3>
                  {educationItems.length > 0 ? (
                    <ul className="space-y-2 text-sm text-slate-300">
                      {educationItems.map((item) => (
                        <li key={item} className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2">
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <DataStateNotice kind="uncollected">{t('person.officialProfilePending')}</DataStateNotice>
                  )}
                </div>
                <div>
                  <h3 className="mb-3 text-sm font-semibold text-white">{t('person.experience')}</h3>
                  {experienceItems.length > 0 ? (
                    <ul className="space-y-2 text-sm text-slate-300">
                      {experienceItems.map((item) => (
                        <li key={item} className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2">
                          {item}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <DataStateNotice kind="uncollected">{t('person.officialProfilePending')}</DataStateNotice>
                  )}
                </div>
                </div>
              </SectionPanel>
            </div>

            {ProfilePublicPropertyDisclosures && <Suspense fallback={null}><ProfilePublicPropertyDisclosures personId={safePersonId} onFiling={setFiling} /></Suspense>}
            <div className="archive-profile-other-grid grid gap-4">
              <div data-person-mobile-finance className="order-2 md:order-none">
                <SectionPanel title={t('person.financeTitle')} eyebrow={t('person.financeEyebrow')}>
                  {financeClaims.length > 0 ? (
                    <ClaimGrid claims={financeClaims} correctionSection="finance" onRequestCorrection={handleRequestCorrection} onRetry={handleRetry} />
                  ) : (
                    <DataStateNotice kind="uncollected">{t('person.finance.empty')}</DataStateNotice>
                  )}
                </SectionPanel>
              </div>
              <div id="judicial-records" data-person-mobile-legal className="order-1 md:order-none">
                <SectionPanel title={t('person.legalTitle')} eyebrow={t('person.reviewedEyebrow')} action={<LegalStatusHelp />}>
                  {legalClaims.length > 0 ? (
                    <ClaimGrid claims={legalClaims} correctionSection="legal" onRequestCorrection={handleRequestCorrection} onRetry={handleRetry} />
                  ) : rawLegalClaims.length > 0 ? (
                    <DataStateNotice kind="pending">{t('person.legal.pending')}</DataStateNotice>
                  ) : (
                    <DataStateNotice kind="uncollected">{t('person.legal.empty')}</DataStateNotice>
                  )}
                </SectionPanel>
              </div>
              <div className="order-3 md:order-none">
                <SectionPanel title={t('person.familyTitle')} eyebrow={t('person.reviewedEyebrow')}>
                  {familyLinksFailed && familyClaims.length > 0 ? <p role="status" className="mb-3 text-sm text-slate-400">{t('person.family.linkLoadError')}</p> : null}
                  {familyClaims.length > 0 ? (
                    <ClaimGrid claims={familyClaims} familyLinks={familyLinks} correctionSection="family" onRequestCorrection={handleRequestCorrection} onRetry={handleRetry} />
                  ) : rawFamilyClaims.length > 0 ? (
                    <DataStateNotice kind="pending">{t('person.family.pending')}</DataStateNotice>
                  ) : (
                    <DataStateNotice kind="uncollected">{t('person.family.empty')}</DataStateNotice>
                  )}
                </SectionPanel>
              </div>
            </div>

            {publicClaims.length > 0 ? (
              <div className="order-3 md:order-none">
                <SectionPanel title={t('person.leadsTitle')} eyebrow={t('person.leadsEyebrow')}>
                  <div className="grid gap-3 md:grid-cols-2">
                    {publicClaims.map((claim) => (
                      <ClaimCard key={claim.claim_id} claim={claim} />
                    ))}
                  </div>
                </SectionPanel>
              </div>
            ) : null}

            <div data-person-feedback-section className="order-4 md:order-none">
              <PersonFeedbackPanel
                personId={person.person_id}
                personName={person.name}
                requestedSection={feedbackRequest?.section}
                requestVersion={feedbackRequest?.version}
              />
            </div>

            <div data-person-mobile-sources className="order-5 md:order-none">
              <SectionPanel title={t('person.sourcesTitle')} eyebrow={t('person.sourcesEyebrow')}>
                <details key={safePersonId} open={!compact} className="mb-3">
                  <summary className="min-h-11 cursor-pointer py-3 text-sm text-accent">{language === 'en' ? 'How to read these sources' : '如何解讀本站資料'}</summary>
                <p className="mb-2 max-w-3xl text-sm leading-6 text-slate-300">
                  {t('person.dataQualityNote')}{' '}
                  <Link className="text-accent hover:text-white" to={dataGuidancePath()}>
                    {t('person.qualityDetails')} →
                  </Link>
                </p>
                </details>
                {profileSources.length > 0 ? (
                  <>
                    {profileSources.length > visibleProfileSources.length ? (
                      <p className="mb-3 text-xs text-slate-500">
                        {t('person.sourcesShowing', { shown: visibleProfileSources.length, total: profileSources.length })}
                      </p>
                    ) : null}
                    <ul className="grid gap-2 md:grid-cols-2">
                      {visibleProfileSources.map((source) => (
                        <li key={source.url}>
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noreferrer"
                            className="pixel-corners block border border-line/70 bg-bg/35 px-3 py-2 text-sm text-accent hover:text-white"
                          >
                            {source.name}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <DataStateNotice kind="uncollected">{t('person.sourcesEmpty')}</DataStateNotice>
                )}
              </SectionPanel>
            </div>
          </div>
        ) : loading ? (
          <div data-data-state="loading" aria-live="polite" className="pixel-corners border border-accent/45 bg-accent/8 px-4 py-8 text-center text-sm text-cyan-100">
            {t('person.loading')}
          </div>
        ) : failedPersonId === safePersonId ? (
          <div><DataStateNotice kind="loadError">{t('person.loadError')}</DataStateNotice><button type="button" onClick={handleRetry} className="mt-3 border border-line px-3 py-2 text-sm text-accent">{t('app.retry')}</button></div>
        ) : (
          <DataStateNotice kind="noPublicData">{t('person.notFound')}</DataStateNotice>
        )}
      </PixelFrame>
    </AppShell>
  );
}
