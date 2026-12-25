import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { HudStatCard } from '../components/HudStatCard';
import { PartyCompanyContributionChart } from '../components/PartyCompanyContributionChart';
import { PartyFinanceCompositionChart } from '../components/PartyFinanceCompositionChart';
import { PartyLegalStatisticsChart } from '../components/PartyLegalStatisticsChart';
import { PartyPeopleStatisticsChart } from '../components/PartyPeopleStatisticsChart';
import { PixelFrame } from '../components/PixelFrame';
import { PlatformFulfillmentList } from '../components/PlatformFulfillmentList';
import { SectionPanel } from '../components/SectionPanel';
import { translateCandidateStatus } from '../data/electionI18n';
import { useI18n } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import type { PublicCandidateListPage, PublicPartyCompanyContributionPage, PublicPersonListPage } from '../lib/publicDataProvider';
import { refreshConfiguredPublicDataProvider } from '../lib/publicDataProviderFactory';
import { dataGuidancePath, partiesPath, personPath, racePath } from '../routes/routePaths';
import { partyTheme } from '../styles/partyThemes';
import type {
  PublicCandidate,
  PublicPartyLegalStatistics,
  PublicPartyPlatformHistory,
  PublicPartyPeopleStatisticRow,
  PublicPartyOfficer,
  PublicPersonListItem,
  PublicPersonStatus,
} from '../types/publicViews';

function formatCurrency(value: number, locale: string) {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'TWD',
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number, locale: string) {
  return new Intl.NumberFormat(locale).format(value);
}

function formatPercent(value: number | null, locale: string) {
  if (value === null) return '—';
  return `${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(value)}%`;
}

const PARTY_PEOPLE_PAGE_SIZE = 8;
const PARTY_OFFICER_PAGE_SIZE = 8;
const CONTRIBUTION_PAGE_SIZE = 10;
const emptyPeoplePage: PublicPersonListPage = { items: [], total: 0 };
const emptyCandidatePage: PublicCandidateListPage = { items: [], total: 0 };
const emptyContributionPage: PublicPartyCompanyContributionPage = { items: [], total: 0 };
const sourceLevelDescriptionKeys = {
  A: 'partyDetail.sourceLevelA',
  B: 'partyDetail.sourceLevelB',
  C: 'partyDetail.sourceLevelC',
  D: 'partyDetail.sourceLevelD',
} as const;

function CompanyDirectorNames({ companyId, names }: { companyId: string; names: string[] }) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [primaryDirector, ...otherDirectors] = names;
  const panelId = `company-${companyId}-other-directors`;

  if (!primaryDirector) return <span>—</span>;

  return (
    <div className="flex max-w-[14rem] flex-col items-end gap-1 text-right">
      <span>{primaryDirector}</span>
      {otherDirectors.length > 0 ? (
        <>
          <button
            type="button"
            aria-controls={panelId}
            aria-expanded={isOpen}
            onClick={() => setIsOpen((current) => !current)}
            className="text-xs text-accent hover:text-white focus:outline-none focus:ring-2 focus:ring-accent/35"
          >
            {isOpen ? t('office.collapseOthers') : t('office.showMorePeople', { count: otherDirectors.length })}
          </button>
          {isOpen ? (
            <div id={panelId} className="grid gap-1 border-r border-line/60 pr-2 text-xs text-slate-400">
              {otherDirectors.map((name, index) => (
                <span key={`${name}-${index}`}>{name}</span>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function getSectionPage(searchParams: URLSearchParams, key: string) {
  const page = Number.parseInt(searchParams.get(key) ?? '1', 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
}

function getVisiblePageNumbers(currentPage: number, pageCount: number) {
  const visibleCount = Math.min(5, pageCount);
  const halfWindow = Math.floor(visibleCount / 2);
  let start = Math.max(1, currentPage - halfWindow);
  const endOverflow = start + visibleCount - 1 - pageCount;

  if (endOverflow > 0) {
    start = Math.max(1, start - endOverflow);
  }

  return Array.from({ length: visibleCount }, (_, index) => start + index);
}

function usePartyPeoplePage(
  partyName: string | null,
  status: PublicPersonStatus,
  page: number,
) {
  const [result, setResult] = useState<PublicPersonListPage>(emptyPeoplePage);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setResult(emptyPeoplePage);

    if (!partyName) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);

    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPeoplePage(
        { party: partyName, status },
        page,
        PARTY_PEOPLE_PAGE_SIZE,
      ))
      .then((nextPage) => {
        if (active) setResult(nextPage);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('Failed to load party people page', error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, partyName, status]);

  return { ...result, loading };
}

function usePartyCandidatePage(partyName: string | null, page: number) {
  const [result, setResult] = useState<PublicCandidateListPage>(emptyCandidatePage);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setResult(emptyCandidatePage);

    if (!partyName) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);

    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPartyCandidatePage(
        partyName,
        page,
        PARTY_PEOPLE_PAGE_SIZE,
      ))
      .then((nextPage) => {
        if (active) setResult(nextPage);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('Failed to load party candidate page', error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, partyName]);

  return { ...result, loading };
}

function usePartyOfficers(partyId: string | null) {
  const [officers, setOfficers] = useState<PublicPartyOfficer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setOfficers([]);

    if (!partyId) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPartyOfficers(partyId))
      .then((items) => {
        if (active) setOfficers(items);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) console.warn('Failed to load party officers', error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [partyId]);

  return { officers, loading };
}

function usePartyPlatformHistory(partyId: string | null) {
  const [records, setRecords] = useState<PublicPartyPlatformHistory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setRecords([]);

    if (!partyId) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPartyPlatformHistory(partyId))
      .then((nextRecords) => {
        if (active) setRecords(nextRecords);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) console.warn('Failed to load party platform history', error);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [partyId]);

  return { records, loading };
}

function usePartyPeopleStatistics(partyName: string | null) {
  const [rows, setRows] = useState<PublicPartyPeopleStatisticRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setRows([]);

    if (!partyName) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPartyPeopleStatistics(partyName))
      .then((nextRows) => {
        if (active) setRows(nextRows);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('Failed to load party people statistics', error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [partyName]);

  return { rows, loading };
}

function usePartyLegalStatistics(partyName: string | null) {
  const [summary, setSummary] = useState<PublicPartyLegalStatistics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setSummary(null);

    if (!partyName) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    setLoading(true);
    void refreshConfiguredPublicDataProvider()
      .then(() => publicDataProvider.loadPartyLegalStatistics(partyName))
      .then((nextSummary) => {
        if (active) setSummary(nextSummary);
      })
      .catch((error: unknown) => {
        if (import.meta.env.DEV) {
          console.warn('Failed to load party legal statistics', error);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [partyName]);

  return { summary, loading };
}

type PartyOfficerGroup = {
  person_id: string;
  person_name: string;
  current_office_label: string | null;
  role_tier: PublicPartyOfficer['role_tier'];
  display_order: number;
  roles: PublicPartyOfficer[];
};

function groupPartyOfficers(officers: PublicPartyOfficer[]) {
  const groups = new Map<string, PublicPartyOfficer[]>();

  officers.forEach((officer) => {
    groups.set(officer.person_id, [...(groups.get(officer.person_id) ?? []), officer]);
  });

  return Array.from(groups.values())
    .map((roles): PartyOfficerGroup => {
      const sortedRoles = roles.slice().sort((left, right) =>
        (left.display_order ?? 9999) - (right.display_order ?? 9999));
      const first = sortedRoles[0];
      return {
        person_id: first.person_id,
        person_name: first.person_name,
        current_office_label: sortedRoles.find((role) => role.current_office_label)?.current_office_label ?? null,
        role_tier: sortedRoles.some((role) => role.role_tier === 'primary') ? 'primary' : sortedRoles[0].role_tier,
        display_order: Math.min(...sortedRoles.map((role) => role.display_order ?? 9999)),
        roles: sortedRoles,
      };
    })
    .sort((left, right) => left.display_order - right.display_order || left.person_name.localeCompare(right.person_name, 'zh-Hant-TW'));
}

function PartyOfficerCard({ officer }: { officer: PartyOfficerGroup }) {
  const { t } = useI18n();

  return (
    <Link
      to={personPath(officer.person_id)}
      className="block pixel-corners border border-line/70 bg-bg/35 p-4 transition hover:border-accent/70 hover:bg-accent/5"
    >
      <h3 className="font-display text-lg text-white">{officer.person_name}</h3>
      <div className="mt-2 space-y-1.5">
        {officer.roles.map((role) => (
          <p key={role.affiliation_id} className="text-sm text-slate-300">
            <span className="text-accent">{role.role_title ?? t('partyDetail.partyOfficer')}</span>
            {role.organization_unit ? <span className="text-slate-500"> / {role.organization_unit}</span> : null}
          </p>
        ))}
      </div>
      {officer.current_office_label ? (
        <p className="mt-3 border-t border-line/50 pt-2 text-xs text-slate-400">{officer.current_office_label}</p>
      ) : null}
    </Link>
  );
}

function PersonMiniCard({
  person,
  eyebrow,
}: {
  person: PublicPersonListItem;
  eyebrow: string;
}) {
  const { t } = useI18n();

  return (
    <Link
      to={personPath(person.person_id)}
      className="block pixel-corners border border-line/70 bg-bg/35 p-4 transition hover:border-accent/70 hover:bg-accent/5"
    >
      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{eyebrow}</p>
      <h3 className="mt-2 font-display text-lg text-white">{person.name}</h3>
      <p className="mt-2 text-sm text-slate-400">
        {[person.display_position_label, person.region_name ?? person.district]
          .filter(Boolean)
          .join(' / ') || t('partyDetail.publicPerson')}
      </p>
    </Link>
  );
}

function CandidateMiniCard({ candidate }: { candidate: PublicCandidate }) {
  const { t } = useI18n();
  const className = "block pixel-corners border border-line/70 bg-bg/35 p-4";
  const content = (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs uppercase tracking-[0.2em] text-slate-500">
          {translateCandidateStatus(candidate, t)}
        </p>
        {candidate.is_incumbent ? (
          <span className="border border-amber-300/50 bg-amber-300/10 px-2 py-0.5 text-[11px] text-amber-200" data-incumbent-badge>
            {t('race.incumbent')}
          </span>
        ) : null}
      </div>
      <h3 className="mt-2 font-display text-lg text-white">{candidate.person_name}</h3>
      <p className="mt-2 text-sm text-slate-400">{candidate.race_title}</p>
    </>
  );

  return candidate.person_id ? (
    <Link to={personPath(candidate.person_id)} className={`${className} transition hover:border-accent/70 hover:bg-accent/5`}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}

function SectionPagination({
  currentPage,
  total,
  pageSize,
  onChange,
}: {
  currentPage: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const { t } = useI18n();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  if (pageCount <= 1) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-4 text-sm text-slate-300">
      <p>{t('event.page', { current: currentPage, total: pageCount })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(1)}
          disabled={currentPage <= 1}
          className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('event.first')}
        </button>
        <button
          type="button"
          onClick={() => onChange(currentPage - 1)}
          disabled={currentPage <= 1}
          className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('event.previous')}
        </button>
        {getVisiblePageNumbers(currentPage, pageCount).map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => onChange(pageNumber)}
            aria-current={pageNumber === currentPage ? 'page' : undefined}
            className={pageNumber === currentPage
              ? 'pixel-corners border border-accent bg-accent/20 px-3 py-2 text-xs text-white'
              : 'pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs transition hover:border-accent/55 hover:text-white'}
          >
            {pageNumber}
          </button>
        ))}
        <button
          type="button"
          onClick={() => onChange(currentPage + 1)}
          disabled={currentPage >= pageCount}
          className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('event.next')}
        </button>
        <button
          type="button"
          onClick={() => onChange(pageCount)}
          disabled={currentPage >= pageCount}
          className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {t('event.last')}
        </button>
      </div>
    </div>
  );
}

function usePartyCompanyContributions(partyId: string | null, page: number) {
  const key = `${partyId}:${page}`;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    status: 'loading' | 'ready' | 'error';
    current: typeof emptyContributionPage;
    top: typeof emptyContributionPage;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!partyId) {
      setResult(null);
      return () => { active = false; };
    }
    setResult({ key, status: 'loading', current: emptyContributionPage, top: emptyContributionPage });

    void Promise.all([
      publicDataProvider.loadPartyCompanyContributionPage(partyId, page, CONTRIBUTION_PAGE_SIZE),
      publicDataProvider.loadPartyCompanyContributionPage(partyId, 1, CONTRIBUTION_PAGE_SIZE),
    ]).then(([current, top]) => {
      if (active) setResult({ key, status: 'ready', current, top });
    }).catch((error: unknown) => {
      if (active) setResult({ key, status: 'error', current: emptyContributionPage, top: emptyContributionPage });
      if (import.meta.env.DEV) console.warn('Failed to load party company contributions', error);
    });

    return () => { active = false; };
  }, [page, partyId, key, attempt]);

  const matches = result?.key === key;
  return {
    current: matches ? result.current : emptyContributionPage,
    top: matches ? result.top : emptyContributionPage,
    loading: Boolean(partyId) && (!matches || result.status === 'loading'),
    error: matches && result.status === 'error',
    retry: () => setAttempt(value => value + 1),
  };
}

export function PartyPage() {
  const { language, t } = useI18n();
  const { partySlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [, setDataVersion] = useState(0);
  const [partyDataReady, setPartyDataReady] = useState(false);
  useEffect(() => {
    setPartyDataReady(false);
    void Promise.allSettled([
      publicDataProvider.loadPartyDirectory(),
      publicDataProvider.loadPartyFinanceData(),
    ]).then(() => {
      setDataVersion((value) => value + 1);
      setPartyDataReady(true);
    });
  }, [partySlug]);
  const party = publicDataProvider.getPartyBySlug(partySlug ?? '');
  const officeholderRequestedPage = getSectionPage(searchParams, 'officePage');
  const candidateRequestedPage = getSectionPage(searchParams, 'candidatePage');
  const officerRequestedPage = getSectionPage(searchParams, 'officerPage');
  const contributionRequestedPage = getSectionPage(searchParams, 'contributionPage');
  const companyContributions = usePartyCompanyContributions(party?.party_id ?? null, contributionRequestedPage);
  const partyOfficers = usePartyOfficers(party?.party_id ?? null);
  const platformHistory = usePartyPlatformHistory(party?.party_id ?? null);
  const officeholders = usePartyPeoplePage(party?.name ?? null, 'current', officeholderRequestedPage);
  const candidates = usePartyCandidatePage(party?.name ?? null, candidateRequestedPage);
  const peopleStatistics = usePartyPeopleStatistics(party?.name ?? null);
  const legalStatistics = usePartyLegalStatistics(party?.name ?? null);
  const annualFinanceFilings = party ? publicDataProvider.getPartyAnnualFinanceFilings(party.party_id) : [];
  const financeSummaries = party ? publicDataProvider.getPartyFinanceSummaries(party.party_id) : [];
  const companySummaries = companyContributions.current.items;
  const sortedCompanySummaries = companyContributions.top.items.slice().sort((left, right) =>
    right.amount_total - left.amount_total || left.company_name.localeCompare(right.company_name, 'zh-Hant-TW'));
  const groupedPartyOfficers = useMemo(() => groupPartyOfficers(partyOfficers.officers), [partyOfficers.officers]);
  const primaryPartyOfficers = groupedPartyOfficers.filter((officer) => officer.role_tier === 'primary');
  const secondaryPartyOfficers = groupedPartyOfficers.filter((officer) => officer.role_tier !== 'primary');
  const secondaryOfficerUnits = Array.from(secondaryPartyOfficers.reduce((units, officer) => {
    const unit = officer.roles[0]?.organization_unit ?? t('partyDetail.otherOfficersTitle');
    units.set(unit, [...(units.get(unit) ?? []), officer]);
    return units;
  }, new Map<string, PartyOfficerGroup[]>()));
  const latestAnnualFinance = annualFinanceFilings.slice().sort((left, right) => right.report_year - left.report_year)[0];
  const latestFinance = financeSummaries.slice().sort((left, right) => right.report_year - left.report_year)[0];
  const hasRegistryProfile = party ? [
    party.registry_no,
    party.founded_date_text,
    party.filed_date_text,
    party.headquarters_address,
    party.contact_phone,
  ].some(Boolean) : false;
  const theme = party ? partyTheme[party.theme_key] : partyTheme.unknown;
  const financeCompositionSegments = latestFinance ? [
    { key: 'individual', label: t('partyDetail.individualDonations'), value: latestFinance.individual_donation_total, color: theme.accent },
    { key: 'business', label: t('parties.businessDonations'), value: latestFinance.business_donation_total, color: theme.primary },
    { key: 'group', label: t('partyDetail.groupDonations'), value: latestFinance.civil_group_donation_total, color: '#67e8f9' },
    { key: 'anonymous', label: t('partyDetail.anonymousDonations'), value: latestFinance.anonymous_donation_total, color: '#fbbf24' },
    { key: 'other', label: t('partyDetail.otherIncome'), value: latestFinance.other_income_total, color: '#f472b6' },
  ] : [];
  const officeholderPageCount = Math.max(1, Math.ceil(officeholders.total / PARTY_PEOPLE_PAGE_SIZE));
  const candidatePageCount = Math.max(1, Math.ceil(candidates.total / PARTY_PEOPLE_PAGE_SIZE));
  const officerPageCount = Math.max(1, Math.ceil(primaryPartyOfficers.length / PARTY_OFFICER_PAGE_SIZE));
  const contributionPageCount = Math.max(1, Math.ceil(companyContributions.current.total / CONTRIBUTION_PAGE_SIZE));
  const officerPage = Math.min(officerRequestedPage, officerPageCount);
  const officeholderPage = Math.min(officeholderRequestedPage, officeholderPageCount);
  const candidatePage = Math.min(candidateRequestedPage, candidatePageCount);
  const contributionPage = Math.min(contributionRequestedPage, contributionPageCount);
  const visiblePartyOfficers = primaryPartyOfficers.slice(
    (officerPage - 1) * PARTY_OFFICER_PAGE_SIZE,
    officerPage * PARTY_OFFICER_PAGE_SIZE,
  );
  const visibleCompanySummaries = companySummaries;
  const updateSectionPage = (
    key: 'officerPage' | 'officePage' | 'candidatePage' | 'contributionPage',
    page: number,
    pageCount: number,
  ) => {
    const nextParams = new URLSearchParams(searchParams);
    const nextPage = Math.min(Math.max(page, 1), pageCount);

    if (nextPage <= 1) {
      nextParams.delete(key);
    } else {
      nextParams.set(key, String(nextPage));
    }

    setSearchParams(nextParams);
  };
  const currency = (value: number) => formatCurrency(value, language);

  return (
    <AppShell>
      <PixelFrame
        className="archive-party-frame"
        title={t('partyDetail.frameTitle')}
        action={
          <Link to={partiesPath()} className="text-[11px] uppercase tracking-[0.22em] text-accent">
            {t('partyDetail.back')}
          </Link>
        }
      >
        {party ? (
          <div className="space-y-6">
            <section data-party-profile-hero className="archive-party-hero pixel-corners border border-line/70 p-4 [background:var(--theme-panel-gradient)] sm:p-5">
              <div
                className="mb-5 h-2 w-full"
                style={{ background: `linear-gradient(90deg, ${theme.primary}, ${theme.accent})` }}
                aria-hidden="true"
              />
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.22em] text-slate-500">{t('partyDetail.eyebrow')}</p>
                  <h1 className="mt-2 font-display text-3xl text-white sm:text-4xl">{party.name}</h1>
                  <p className="mt-2 text-sm text-slate-400">
                    {party.short_name ? t('partyDetail.shortName', { name: party.short_name }) : ''}
                    {t('partyDetail.description')}
                  </p>
                </div>
                <Link
                  to={dataGuidancePath()}
                  className="pixel-corners border border-accent/50 bg-accent/10 px-4 py-3 text-sm text-accent transition hover:border-accent"
                >
                  {t('partyDetail.viewDataNotes')}
                </Link>
              </div>

              <dl className="mt-5 grid grid-cols-2 gap-2 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">
                <HudStatCard
                  label={t('partyDetail.income')}
                  value={<span className="font-display text-xl text-signal">{latestFinance ? currency(latestFinance.income_total) : t('parties.awaitingData')}</span>}
                />
                <HudStatCard
                  label={t('partyDetail.expense')}
                  value={<span className="font-display text-xl text-white">{latestFinance ? currency(latestFinance.expense_total) : t('parties.awaitingData')}</span>}
                />
                <HudStatCard
                  label={t('partyDetail.balance')}
                  value={<span className="font-display text-xl text-white">{latestFinance ? currency(latestFinance.balance_amount) : t('parties.awaitingData')}</span>}
                />
                <HudStatCard label={t('parties.companySummaries')} value={companyContributions.loading || companyContributions.error ? '—' : t('partyDetail.reviewedCount', { count: companyContributions.current.total })} />
                <HudStatCard label={t('parties.chairperson')} value={party.chairperson_name ?? t('parties.registryPending')} />
                <HudStatCard label={t('parties.founded')} value={party.founded_date_text ?? t('parties.registryPending')} />
              </dl>
            </section>

            {hasRegistryProfile ? (
              <SectionPanel title={t('partyDetail.registryTitle')} eyebrow={t('partyDetail.registryEyebrow')}>
                <dl className="grid gap-3 text-sm text-slate-300 md:grid-cols-2 xl:grid-cols-3">
                  {[
                    [t('partyDetail.registryNo'), party.registry_no],
                    [t('partyDetail.foundedDate'), party.founded_date_text],
                    [t('partyDetail.filedDate'), party.filed_date_text],
                    [t('partyDetail.headquarters'), party.headquarters_address],
                    [t('partyDetail.phone'), party.contact_phone],
                  ].filter((item): item is [string, string] => Boolean(item[1])).map(([label, value]) => (
                    <div key={label} className="pixel-corners border border-line/70 bg-bg/35 p-4">
                      <dt className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</dt>
                      <dd className="mt-2 break-words text-white">{value}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-line/60 pt-4 text-sm">
                  {party.source_url ? (
                    <a href={party.source_url} target="_blank" rel="noreferrer" className="text-accent hover:text-white">
                      {t('partyDetail.registrySourceLink')}
                    </a>
                  ) : null}
                  {party.official_site_url ? (
                    <a href={party.official_site_url} target="_blank" rel="noreferrer" className="text-accent hover:text-white">
                      {t('partyDetail.officialSite')}
                    </a>
                  ) : null}
                </div>
              </SectionPanel>
            ) : null}

            <SectionPanel title={t('partyDetail.officersTitle')} eyebrow={t('partyDetail.officersEyebrow')}>
              {partyOfficers.loading ? (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('office.loading')}
                </p>
              ) : visiblePartyOfficers.length > 0 ? (
                <>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {visiblePartyOfficers.map((officer) => (
                      <PartyOfficerCard key={officer.person_id} officer={officer} />
                    ))}
                  </div>
                  <SectionPagination
                    currentPage={officerPage}
                    total={primaryPartyOfficers.length}
                    pageSize={PARTY_OFFICER_PAGE_SIZE}
                    onChange={(page) => updateSectionPage('officerPage', page, officerPageCount)}
                  />
                  {secondaryPartyOfficers.length > 0 ? (
                    <details className="mt-5 pixel-corners border border-line/70 bg-bg/25">
                      <summary className="cursor-pointer px-4 py-3 text-sm text-white marker:text-accent">
                        <span className="font-semibold">{t('partyDetail.otherOfficersTitle')}</span>
                        <span className="ml-3 text-xs text-slate-500">{t('partyDetail.otherOfficersSummary')} ({secondaryPartyOfficers.length})</span>
                      </summary>
                      <div className="space-y-5 border-t border-line/60 p-4">
                        {secondaryOfficerUnits.map(([unit, officers]) => (
                          <section key={unit}>
                            <h4 className="mb-3 text-xs uppercase tracking-[0.2em] text-slate-500">{unit}</h4>
                            <div className="grid gap-3 lg:grid-cols-2">
                              {officers.map((officer) => (
                                <PartyOfficerCard key={officer.person_id} officer={officer} />
                              ))}
                            </div>
                          </section>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </>
              ) : (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.noOfficers')}
                </p>
              )}
            </SectionPanel>

            <SectionPanel title={t('partyDetail.peopleTitle')} eyebrow={t('partyDetail.peopleEyebrow')}>
              <div className="grid gap-4 xl:grid-cols-2">
                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="font-display text-lg text-white">{t('partyDetail.officeholders')}</h3>
                    <span className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('common.peopleCount', { count: officeholders.total })}</span>
                  </div>
                  {officeholders.loading ? (
                    <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                      {t('office.loading')}
                    </p>
                  ) : officeholders.items.length > 0 ? (
                    <>
                      <div className="grid gap-3">
                        {officeholders.items.map((person) => (
                          <PersonMiniCard
                            key={person.person_id}
                            person={person}
                            eyebrow={person.role_label || t('partyDetail.currentOffice')}
                          />
                        ))}
                      </div>
                      <SectionPagination
                        currentPage={officeholderPage}
                        total={officeholders.total}
                        pageSize={PARTY_PEOPLE_PAGE_SIZE}
                        onChange={(page) => updateSectionPage('officePage', page, officeholderPageCount)}
                      />
                    </>
                  ) : (
                    <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                      {t('partyDetail.noOfficeholders')}
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <h3 className="font-display text-lg text-white">{t('partyDetail.candidates')}</h3>
                    <span className="text-xs uppercase tracking-[0.2em] text-slate-500">{t('partyDetail.candidateCount', { count: candidates.total })}</span>
                  </div>
                  {candidates.loading ? (
                    <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                      {t('office.loading')}
                    </p>
                  ) : candidates.items.length > 0 ? (
                    <>
                      <div className="grid gap-3" data-testid="active-party-candidates">
                        {candidates.items.map((candidate) => (
                          <CandidateMiniCard
                            key={candidate.candidate_id}
                            candidate={candidate}
                          />
                        ))}
                      </div>
                      <SectionPagination
                        currentPage={candidatePage}
                        total={candidates.total}
                        pageSize={PARTY_PEOPLE_PAGE_SIZE}
                        onChange={(page) => updateSectionPage('candidatePage', page, candidatePageCount)}
                      />
                    </>
                  ) : (
                    <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                      {t('partyDetail.noCandidates')}
                    </p>
                  )}
                </div>
              </div>
            </SectionPanel>

            <SectionPanel title={t('partyDetail.platformHistoryTitle')} eyebrow={t('partyDetail.platformHistoryEyebrow')}>
              {platformHistory.loading ? (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.platformHistoryLoading')}
                </p>
              ) : platformHistory.records.length > 0 ? (
                <div className="space-y-4">
                  {platformHistory.records.map((record) => (
                    <article
                      key={record.result_id}
                      data-party-platform-record={record.election_year}
                      className="pixel-corners border border-line/70 bg-bg/35 p-4 sm:p-5"
                    >
                      <div className="flex flex-col gap-3 border-b border-line/60 pb-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{record.election_year}</p>
                          <h3 className="mt-1 font-display text-xl text-white">{record.race_title}</h3>
                          <p className="mt-2 text-sm text-slate-400">
                            {t('race.number')} {record.party_ballot_number}
                            {' · '}{t('race.votes')} {formatNumber(record.vote_count, language)}
                            {' · '}{t('race.voteRate')} {formatPercent(record.vote_rate, language)}
                            {' · '}{t('race.partyListSeats')} {record.allocated_seats}
                          </p>
                        </div>
                        <Link to={racePath(record.race_id)} className="shrink-0 text-xs text-accent hover:text-white">
                          {t('partyDetail.platformHistoryViewRace')}
                        </Link>
                      </div>
                      <div className="pt-4">
                        <PlatformFulfillmentList
                          targetId={record.result_id}
                          title={t('race.partyListOfficialPlatform')}
                          votingBlockedReason={record.allocated_seats > 0 ? undefined : 'party_threshold'}
                        />
                      </div>
                      {record.platform_source_url ? (
                        <a href={record.platform_source_url} target="_blank" rel="noreferrer" className="mt-4 inline-block text-xs text-accent hover:text-white">
                          {t('race.partyListViewPlatform')}
                        </a>
                      ) : null}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.platformHistoryUnavailable')}
                </p>
              )}
            </SectionPanel>

            <SectionPanel title={t('partyDetail.peopleStatsTitle')} eyebrow={t('partyDetail.peopleStatsEyebrow')}>
              {peopleStatistics.loading ? (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.peopleStatsLoading')}
                </p>
              ) : peopleStatistics.rows[0] && peopleStatistics.rows[0].total_people > 0 ? (
                <>
                  <PartyPeopleStatisticsChart
                    rows={peopleStatistics.rows}
                    accent={theme.accent}
                    labels={{
                      dimensions: {
                        current_status: t('partyDetail.peopleStatsCurrentStatus'),
                        gender: t('partyDetail.peopleStatsGender'),
                        age: t('partyDetail.peopleStatsAge'),
                        education: t('partyDetail.peopleStatsEducation'),
                      },
                      buckets: {
                        current: t('partyDetail.peopleStatsCurrent'),
                        not_current: t('partyDetail.peopleStatsNotCurrent'),
                        male: t('partyDetail.peopleStatsMale'),
                        female: t('partyDetail.peopleStatsFemale'),
                        under_40: t('partyDetail.peopleStatsUnder40'),
                        '40_49': t('partyDetail.peopleStats40To49'),
                        '50_59': t('partyDetail.peopleStats50To59'),
                        '60_plus': t('partyDetail.peopleStats60Plus'),
                        doctorate: t('event.educationDoctorate'),
                        master: t('event.educationMaster'),
                        university: t('event.educationUniversity'),
                        tertiary_unspecified: t('event.educationTertiaryUnspecified'),
                        junior_college: t('event.educationJuniorCollege'),
                        high_school: t('event.educationHighSchool'),
                        secondary_or_below: t('event.educationSecondaryOrBelow'),
                        other: t('event.educationOther'),
                        unknown: t('event.educationUnknown'),
                      },
                      currentRatio: t('partyDetail.peopleStatsCurrentRatio'),
                      peopleUnit: (count) => t('partyDetail.legalPeopleCount', { count }),
                    }}
                  />
                  <p className="mt-5 border-t border-line/60 pt-4 text-xs leading-6 text-slate-500">
                    {t('partyDetail.peopleStatsScopeNote')}
                  </p>
                </>
              ) : (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.peopleStatsUnavailable')}
                </p>
              )}
            </SectionPanel>

            <SectionPanel title={t('partyDetail.legalTitle')} eyebrow={t('partyDetail.legalEyebrow')}>
              {legalStatistics.loading ? (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.legalLoading')}
                </p>
              ) : legalStatistics.summary && legalStatistics.summary.total_people > 0 ? (
                <>
                  <PartyLegalStatisticsChart
                    summary={legalStatistics.summary}
                    accent={theme.accent}
                    labels={{
                      peopleDistribution: t('partyDetail.legalPeopleDistribution'),
                      finalConviction: t('partyDetail.legalFinalConviction'),
                      nonFinal: t('partyDetail.legalNonFinal'),
                      other: t('partyDetail.legalOther'),
                      acquittalOnly: t('partyDetail.legalAcquittalOnly'),
                      noConfirmed: t('partyDetail.legalNoConfirmed'),
                      confirmedPeople: t('partyDetail.legalConfirmedPeople'),
                      records: t('partyDetail.legalRecords'),
                      recordBreakdown: t('partyDetail.legalRecordBreakdown'),
                      peopleUnit: (count) => t('partyDetail.legalPeopleCount', { count }),
                      recordsUnit: (count) => t('partyDetail.legalRecordCount', { count }),
                    }}
                  />
                  <p className="mt-5 border-t border-line/60 pt-4 text-xs leading-6 text-slate-500">
                    {t('partyDetail.legalScopeNote')}
                  </p>
                </>
              ) : (
                <p className="pixel-corners border border-line/70 bg-bg/35 p-4 text-sm text-slate-400">
                  {t('partyDetail.legalUnavailable')}
                </p>
              )}
            </SectionPanel>

            {latestFinance ? (
              <SectionPanel title={t('partyDetail.financeTitle', { year: latestFinance.report_year })} eyebrow={t('partyDetail.financeEyebrow')}>
                <div className="mb-5 pixel-corners border border-line/70 p-4 [background:var(--theme-panel-gradient)] sm:p-5">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b border-line/60 pb-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-[0.24em] text-slate-500">{t('partyDetail.financeMixEyebrow')}</p>
                      <h4 className="mt-1 font-display text-lg text-white">{t('partyDetail.financeMixTitle')}</h4>
                    </div>
                    <span className="text-xs text-slate-500">{latestFinance.report_year}</span>
                  </div>
                  <PartyFinanceCompositionChart
                    ariaLabel={t('partyDetail.financeMixAria', { year: latestFinance.report_year })}
                    totalLabel={t('partyDetail.financeMixTotal')}
                    totalIncome={latestFinance.income_total}
                    segments={financeCompositionSegments}
                    unclassifiedLabel={t('partyDetail.financeMixUnclassified')}
                    formatValue={currency}
                    locale={language}
                  />
                </div>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
                  {[
                    [t('partyDetail.individualDonations'), latestFinance.individual_donation_total],
                    [t('parties.businessDonations'), latestFinance.business_donation_total],
                    [t('partyDetail.groupDonations'), latestFinance.civil_group_donation_total],
                    [t('partyDetail.anonymousDonations'), latestFinance.anonymous_donation_total],
                    [t('partyDetail.otherIncome'), latestFinance.other_income_total],
                  ].map(([label, value]) => (
                    <div key={label} className="pixel-corners border border-line/70 bg-bg/35 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</p>
                      <p className="mt-2 font-display text-lg text-white">{currency(Number(value))}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-4 text-xs text-slate-500">
                  {t('partyDetail.source')}:{' '}
                  {latestFinance.source_url ? (
                    <a href={latestFinance.source_url} target="_blank" rel="noreferrer" className="text-accent hover:text-white">
                      {latestFinance.source_name ?? t('partyDetail.donationData')}
                    </a>
                  ) : (
                    latestFinance.source_name ?? t('partyDetail.sourceAwaiting')
                  )}
                  {t('partyDetail.financeBoundary')}
                </p>
              </SectionPanel>
            ) : null}

            {latestAnnualFinance ? (
              <SectionPanel
                title={t('partyDetail.annualFinanceTitle', { year: latestAnnualFinance.report_year })}
                eyebrow={t('partyDetail.annualFinanceEyebrow')}
              >
                <div className="grid gap-3 md:grid-cols-3">
                  {[
                    [
                      t('partyDetail.annualFinanceFilingLabel'),
                      t(`partyDetail.annualFinanceFiling.${latestAnnualFinance.filing_status}`),
                    ],
                    [
                      t('partyDetail.annualFinanceRatificationLabel'),
                      t(`partyDetail.annualFinanceRatification.${latestAnnualFinance.ratification_status}`),
                    ],
                    [
                      t('partyDetail.annualFinanceAssemblyLabel'),
                      t(`partyDetail.annualFinanceAssembly.${latestAnnualFinance.assembly_approval_status}`),
                    ],
                  ].map(([label, value]) => (
                    <div key={label} className="pixel-corners border border-line/70 bg-bg/35 p-4">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</p>
                      <p className="mt-2 font-display text-lg text-white">{value}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <a
                    href={latestAnnualFinance.report_pdf_url ?? latestAnnualFinance.detail_url}
                    target="_blank"
                    rel="noreferrer"
                    className="pixel-corners border border-accent/60 bg-accent/10 px-4 py-2 text-sm text-accent transition hover:bg-accent/20 hover:text-white"
                  >
                    {latestAnnualFinance.report_pdf_url
                      ? t('partyDetail.annualFinanceReportLink')
                      : t('partyDetail.annualFinanceDetailLink')}
                  </a>
                  <a
                    href={latestAnnualFinance.source_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-slate-500 underline decoration-line underline-offset-4 hover:text-white"
                  >
                    {latestAnnualFinance.source_name}
                  </a>
                </div>
                <p className="mt-4 border-t border-line/60 pt-4 text-xs leading-6 text-slate-500">
                  {t('partyDetail.annualFinanceBoundary')}
                </p>
              </SectionPanel>
            ) : null}

            <SectionPanel title={t('partyDetail.companyTitle')} eyebrow={t('partyDetail.companyEyebrow')}>
              {companyContributions.loading ? <p className="text-sm text-slate-400">{t('app.loading')}</p> : companyContributions.error ? <div>
                <p role="alert" className="text-sm text-slate-300">{t('app.loadError')}</p>
                <button type="button" className="mt-3 border border-accent px-3 py-2 text-accent" onClick={companyContributions.retry}>{t('app.retry')}</button>
              </div> : companyContributions.current.total > 0 ? (
                <>
                  <div className="mb-5 pixel-corners border border-line/70 p-4 [background:var(--theme-panel-gradient)] sm:p-5">
                    <div className="mb-4 border-b border-line/60 pb-3">
                      <p className="text-[10px] uppercase tracking-[0.24em] text-slate-500">{t('partyDetail.topCompaniesChartEyebrow')}</p>
                      <h4 className="mt-1 font-display text-lg text-white">{t('partyDetail.topCompaniesChartTitle')}</h4>
                    </div>
                    <PartyCompanyContributionChart
                      rows={sortedCompanySummaries}
                      amountLabel={t('partyDetail.companyDonationChartAria')}
                      countLabel={(count) => t('partyDetail.donationTimes', { count })}
                      formatValue={currency}
                      accent={theme.accent}
                    />
                  </div>
                  <div className="grid gap-3 lg:grid-cols-2">
                    {visibleCompanySummaries.map((summary) => (
                      <article key={`${summary.party_id}-${summary.company_id}`} className="pixel-corners border border-line/70 bg-bg/35 p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h3 className="font-display text-lg text-white">{summary.company_name}</h3>
                            <p className="mt-1 text-sm text-slate-400">{t('partyDetail.yearSummary', { year: summary.report_year })}</p>
                          </div>
                          <span data-party-source-level className="rounded-sm border border-signal/50 bg-signal/10 px-2 py-1 text-xs text-signal">
                            {t('partyDetail.sourceLevelLabel', { level: summary.confidence_level })}
                            {'｜'}
                            {t(sourceLevelDescriptionKeys[summary.confidence_level])}
                          </span>
                        </div>
                        <dl className="mt-4 grid gap-2 text-sm text-slate-300">
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.summaryAmount')}</dt>
                            <dd>{currency(summary.amount_total)}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.recordCount')}</dt>
                            <dd>{summary.donation_count}</dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.companyRepresentative')}</dt>
                            <dd className="text-right">{summary.representative_name ?? '—'}</dd>
                          </div>
                          <div className="flex items-start justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.companyDirectors')}</dt>
                            <dd><CompanyDirectorNames companyId={summary.company_id} names={summary.director_names} /></dd>
                          </div>
                          {summary.registry_source_name ? (
                            <div className="flex justify-between gap-3">
                              <dt className="text-slate-500">{t('partyDetail.registrySource')}</dt>
                              <dd className="text-right">
                                {summary.registry_source_url ? (
                                  <a href={summary.registry_source_url} target="_blank" rel="noreferrer" className="text-accent hover:text-white">
                                    {summary.registry_source_name}
                                  </a>
                                ) : (
                                  summary.registry_source_name
                                )}
                              </dd>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.source')}</dt>
                            <dd className="text-right">
                              {summary.source_url ? (
                                <a href={summary.source_url} target="_blank" rel="noreferrer" className="text-accent hover:text-white">
                                  {summary.source_name ?? t('partyDetail.donationData')}
                                </a>
                              ) : (
                                summary.source_name ?? t('partyDetail.sourceAwaiting')
                              )}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-3">
                            <dt className="text-slate-500">{t('partyDetail.reviewedAt')}</dt>
                            <dd>{summary.reviewed_at ?? t('partyDetail.reviewAwaiting')}</dd>
                          </div>
                        </dl>
                      </article>
                  ))}
                  </div>
                  <SectionPagination
                    currentPage={contributionPage}
                    total={companyContributions.current.total}
                    pageSize={CONTRIBUTION_PAGE_SIZE}
                    onChange={(page) => updateSectionPage('contributionPage', page, contributionPageCount)}
                  />
                </>
              ) : (
                <p className="text-sm text-slate-400">{t('partyDetail.noCompanySummaries')}</p>
              )}
            </SectionPanel>
          </div>
        ) : partyDataReady ? (
          <div className="space-y-3 text-sm text-slate-300">
            <h2 className="font-display text-2xl text-white">{t('partyDetail.notFound')}</h2>
            <p>{t('partyDetail.notFoundBody')}</p>
          </div>
        ) : (
          <div className="py-8 text-sm text-slate-400">{t('app.loading')}</div>
        )}
      </PixelFrame>
    </AppShell>
  );
}
