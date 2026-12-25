import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { PixelFrame } from '../components/PixelFrame';
import { pickPersonCandidateSprite } from '../data/defaultCharacterAssets';
import { useI18n } from '../i18n';
import type { TranslationKey } from '../i18n';
import { getCountyRegionLabel } from '../lib/countyRegions';
import { publicDataProvider } from '../lib/publicData';
import { PUBLIC_PEOPLE_PAGE_SIZE as PAGE_SIZE, PublicPageOutOfRangeError } from '../lib/publicReadContracts';
import { refreshConfiguredPublicDataProvider } from '../lib/publicDataProviderFactory';
import { getPersonDisplayPosition, normalizePartyLabel, toPartyThemeKey } from '../lib/personData';
import { peoplePath, personPath } from '../routes/routePaths';
import { partyTheme } from '../styles/partyThemes';
import type { PublicPersonFilters, PublicPersonListItem, PublicPersonRole, PublicPersonStatus } from '../types/publicViews';

const roleOptionDefinitions: { value: PublicPersonRole; labelKey: TranslationKey }[] = [
  { value: 'president', labelKey: 'people.role.president' },
  { value: 'vice_president', labelKey: 'people.role.vice_president' },
  { value: 'legislator', labelKey: 'people.role.legislator' },
  { value: 'local_chief', labelKey: 'people.role.local_chief' },
  { value: 'local_deputy', labelKey: 'people.role.local_deputy' },
  { value: 'agency_head', labelKey: 'people.role.agency_head' },
  { value: 'councilor', labelKey: 'people.role.councilor' },
  { value: 'party_officer', labelKey: 'people.role.party_officer' },
  { value: 'candidate', labelKey: 'people.role.candidate' },
  { value: 'other', labelKey: 'people.role.other' },
];

const statusOptionDefinitions: { value: PublicPersonStatus; labelKey: TranslationKey }[] = [
  { value: 'current', labelKey: 'people.status.current' },
  { value: 'candidate', labelKey: 'people.status.candidate' },
  { value: 'former', labelKey: 'people.status.former' },
  { value: 'other', labelKey: 'people.status.other' },
];

const priorityPartyOrder = ['民主進步黨', '中國國民黨', '台灣民眾黨'];
const independentPartyLabels = new Set(['無黨籍', '無黨籍及未經政黨推薦']);

function normalizedPartySortLabel(party: string) {
  if (party === '臺灣民眾黨') return '台灣民眾黨';
  if (party === '臺灣基進') return '台灣基進';
  return party;
}

function comparePartyOptions(left: string, right: string) {
  const leftLabel = normalizedPartySortLabel(left);
  const rightLabel = normalizedPartySortLabel(right);
  const leftIndependent = independentPartyLabels.has(leftLabel);
  const rightIndependent = independentPartyLabels.has(rightLabel);

  if (leftIndependent !== rightIndependent) {
    return leftIndependent ? 1 : -1;
  }

  const leftPriority = priorityPartyOrder.indexOf(leftLabel);
  const rightPriority = priorityPartyOrder.indexOf(rightLabel);

  if (leftPriority !== -1 || rightPriority !== -1) {
    if (leftPriority === -1) return 1;
    if (rightPriority === -1) return -1;
    return leftPriority - rightPriority;
  }

  if (leftLabel === '未知政黨' || rightLabel === '未知政黨') {
    if (leftLabel === rightLabel) return 0;
    return leftLabel === '未知政黨' ? 1 : -1;
  }

  return leftLabel.localeCompare(rightLabel, 'zh-Hant-TW');
}

function getFilters(searchParams: URLSearchParams): PublicPersonFilters {
  return {
    query: searchParams.get('q') ?? undefined,
    regionId: searchParams.get('region') ?? undefined,
    party: searchParams.get('party') ?? undefined,
    role: (searchParams.get('role') as PublicPersonRole | null) ?? undefined,
    status: (searchParams.get('status') as PublicPersonStatus | null) ?? undefined,
  };
}

function getPage(searchParams: URLSearchParams) {
  const page = Number.parseInt(searchParams.get('page') ?? '1', 10);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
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

function SelectFilter({
  label,
  value,
  options,
  onChange,
  allLabel,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  allLabel: string;
}) {
  return (
    <label className="block">
      <span className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-2 w-full pixel-corners border border-line/70 bg-bg/70 px-3 py-2 text-sm text-white outline-none focus:border-accent"
      >
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function KeywordFilter({
  value,
  onSearch,
  label,
  buttonLabel,
}: {
  value: string;
  onSearch: (value: string) => void;
  label: string;
  buttonLabel: string;
}) {
  const [draftValue, setDraftValue] = useState(value);

  useEffect(() => {
    setDraftValue(value);
  }, [value]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSearch(draftValue.trim());
  };

  return (
    <form onSubmit={handleSubmit} className="block">
      <span className="text-xs uppercase tracking-[0.2em] text-slate-500">{label}</span>
      <input
        value={draftValue}
        onChange={(event) => setDraftValue(event.target.value)}
        placeholder={label}
        className="mt-2 w-full pixel-corners border border-line/70 bg-bg/70 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-accent"
      />
      <button
        type="submit"
        className="mt-2 w-full pixel-corners border border-accent/70 bg-accent/15 px-3 py-2 text-sm text-accent transition hover:bg-accent/25 hover:text-white"
      >
        {buttonLabel}
      </button>
    </form>
  );
}

export function PeoplePage() {
  const { t, language } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const feedbackMode = searchParams.get('feedback') === '1';
  const navigationType = useNavigationType();
  const { state, key: locationKey } = useLocation();
  const feedbackHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (feedbackMode && state?.openFeedbackPicker === true && navigationType !== 'POP') {
      feedbackHeading.current?.focus({ preventScroll: true });
    }
  }, [feedbackMode, navigationType, state, locationKey]);
  const filters = getFilters(searchParams);
  const { party, query, regionId, role, status } = filters;
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const advancedFiltersId = useId();
  const advancedFilterCount = [party, regionId, role, status].filter(Boolean).length;
  const requestedPage = getPage(searchParams);
  const [peoplePage, setPeoplePage] = useState<{ items: PublicPersonListItem[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);
  const [, setReferenceVersion] = useState(0);

  useEffect(() => {
    void Promise.allSettled([
      publicDataProvider.loadRegionDirectory(),
      publicDataProvider.loadPartyDirectory(),
    ]).then(() => setReferenceVersion((value) => value + 1));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    setPeoplePage({ items: [], total: 0 });

    const requestFilters = { party, query, regionId, role, status };
    const restoreFirstPage = () => {
      setSearchParams((currentParams) => {
        const nextParams = new URLSearchParams(currentParams);
        nextParams.delete('page');
        return nextParams;
      }, { replace: true });
    };

    void refreshConfiguredPublicDataProvider()
      .then(() => regionId ? publicDataProvider.loadRegionDirectory() : undefined)
      .then(() => publicDataProvider.loadPeoplePage(requestFilters, requestedPage, PAGE_SIZE))
      .then((nextPage) => {
        if (active) {
          if (requestedPage > 1 && nextPage.items.length === 0
            && Number.isFinite(nextPage.total) && nextPage.total >= 0
            && (requestedPage - 1) * PAGE_SIZE >= nextPage.total) {
            restoreFirstPage();
            return;
          }
          setPeoplePage(nextPage);
          setLoading(false);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          if (requestedPage > 1 && error instanceof PublicPageOutOfRangeError) {
            restoreFirstPage();
            return;
          }
          setLoading(false);
          setLoadError(true);
          if (import.meta.env.DEV) {
            console.warn('Failed to load people page', error);
          }
        }
      });

    return () => {
      active = false;
    };
  }, [party, query, regionId, role, status, requestedPage, requestVersion, setSearchParams]);

  const people = peoplePage.items;
  const pageCount = Math.max(1, Math.ceil(peoplePage.total / PAGE_SIZE));
  const currentPage = Math.min(requestedPage, pageCount);
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const visiblePageNumbers = getVisiblePageNumbers(currentPage, pageCount);
  const regionOptions = publicDataProvider
    .getStageRegions()
    .filter((region) => region.level === 'county_city')
    .map((region) => ({ value: region.id, label: getCountyRegionLabel(region, language) }));
  const roleOptions = useMemo(
    () => roleOptionDefinitions.map((option) => ({ value: option.value, label: t(option.labelKey) })),
    [t],
  );
  const statusOptions = useMemo(
    () => statusOptionDefinitions.map((option) => ({ value: option.value, label: t(option.labelKey) })),
    [t],
  );
  const partyOptions = Array.from(new Set(publicDataProvider.getParties().map((item) => normalizePartyLabel(item.name))))
    .sort(comparePartyOptions)
    .map((item) => ({ value: item, label: item }));
  const activeFilterItems = [
    query ? { label: t('people.name'), value: query } : null,
    regionId ? { label: t('people.region'), value: regionOptions.find((option) => option.value === regionId)?.label ?? regionId } : null,
    party ? { label: t('people.party'), value: party } : null,
    role ? { label: t('people.role'), value: roleOptions.find((option) => option.value === role)?.label ?? role } : null,
    status ? { label: t('people.status'), value: statusOptions.find((option) => option.value === status)?.label ?? status } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item));

  const updateFilter = (key: string, value: string) => {
    const nextParams = new URLSearchParams(searchParams);

    if (value) {
      nextParams.set(key, value);
    } else {
      nextParams.delete(key);
    }

    nextParams.delete('page');
    setSearchParams(nextParams);
  };

  const updatePage = (page: number) => {
    const nextParams = new URLSearchParams(searchParams);
    const nextPage = Math.min(Math.max(page, 1), pageCount);

    if (nextPage <= 1) {
      nextParams.delete('page');
    } else {
      nextParams.set('page', String(nextPage));
    }

    setSearchParams(nextParams);
  };

  return (
    <AppShell>
      <header className="archive-page-heading archive-secondary-heading"><p className="text-xs text-accent">ARCHIVE / PEOPLE</p><h1 ref={feedbackHeading} tabIndex={feedbackMode ? -1 : undefined}>{feedbackMode ? (language === 'en' ? 'Feedback' : '回饋') : t('people.title')}</h1></header>
      {feedbackMode && (
        <section data-feedback-person-picker aria-label={language === 'en' ? 'Choose a person for feedback' : '選擇回饋人物'} className="mb-3 rounded border border-accent/50 bg-panel/70 px-4 py-3 text-sm text-fg">
          <p className="font-semibold">{language === 'en' ? 'Choose the person whose information you want to add or correct.' : '請選擇要補充資料或回報問題的人物。'}</p>
          <p className="mt-1 text-slate-300">{language === 'en' ? 'Search by name, then select a result to open the existing feedback form.' : '可先搜尋姓名，點選人物後即可開啟原本的回饋表單。'}</p>
          <p className="mt-2 text-xs text-slate-400">{language === 'en' ? 'Other questions about the site: ' : '其他站務問題：'}<a className="text-accent underline" href="mailto:support@pow4vote.org">{language === 'en' ? 'email support' : '電子郵件聯絡'}</a></p>
        </section>
      )}
      <div className="archive-people-directory grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="space-y-3">
          <PixelFrame className="max-lg:p-3">
            <h2 className="hud-divider relative mb-4 hidden pb-3 font-display text-xs uppercase tracking-[0.32em] text-accent lg:block">
              {t('people.filterTitle')}
            </h2>
            <div className="space-y-2 lg:space-y-4">
              <KeywordFilter value={filters.query ?? ''} onSearch={(value) => updateFilter('q', value)} label={t('people.keyword')} buttonLabel={t('common.search')} />

              <button
                type="button"
                aria-controls={advancedFiltersId}
                aria-expanded={advancedFiltersOpen}
                onClick={() => setAdvancedFiltersOpen((open) => !open)}
                className="pixel-corners flex min-h-11 w-full items-center justify-between gap-3 border border-line/70 bg-bg/35 px-3 py-2 text-left text-sm text-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent lg:hidden"
              >
                <span>{t('people.filterTitle')}{advancedFilterCount > 0 ? ` (${advancedFilterCount})` : ''}</span>
                <span aria-hidden="true">{advancedFiltersOpen ? '−' : '+'}</span>
              </button>
              <div id={advancedFiltersId} className={advancedFiltersOpen ? 'space-y-4' : 'hidden space-y-4 lg:block'}>
                <SelectFilter label={t('people.region')} value={filters.regionId ?? ''} options={regionOptions} onChange={(value) => updateFilter('region', value)} allLabel={t('common.all')} />
                <SelectFilter label={t('people.party')} value={filters.party ?? ''} options={partyOptions} onChange={(value) => updateFilter('party', value)} allLabel={t('common.all')} />
                <SelectFilter label={t('people.role')} value={filters.role ?? ''} options={roleOptions} onChange={(value) => updateFilter('role', value)} allLabel={t('common.all')} />
                <SelectFilter label={t('people.status')} value={filters.status ?? ''} options={statusOptions} onChange={(value) => updateFilter('status', value)} allLabel={t('common.all')} />
              </div>

              <Link
                to={feedbackMode ? peoplePath({ feedback: '1' }) : peoplePath()}
                className={`pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-center text-sm text-slate-300 hover:border-accent/55 hover:text-white ${advancedFiltersOpen || activeFilterItems.length > 0 ? 'block' : 'hidden lg:block'}`}
              >
                {t('common.clearFilters')}
              </Link>
            </div>
          </PixelFrame>
        </aside>

        <PixelFrame
          title={t('people.title')}
          action={
            <span className="text-[11px] uppercase tracking-[0.22em] text-slate-500">
              {t('common.recordsPage', { count: loading ? '...' : loadError ? '—' : peoplePage.total, currentPage, pageCount })}
            </span>
          }
        >
          <div className="mb-2 grid gap-2 lg:mb-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.42fr)]">
            <div className={`pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs leading-5 text-slate-300 ${activeFilterItems.length > 0 ? "" : "hidden lg:block"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-500">{t('people.currentFilters')}</span>
                {activeFilterItems.length > 0 ? (
                  activeFilterItems.map((item) => (
                    <span key={item.label} className="pixel-corners border border-line/70 bg-panelAlt/45 px-2 py-1 text-slate-200">
                      {item.label}：{item.value}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">{t('people.allPeople')}</span>
                )}
              </div>
              <p className="mt-2 hidden text-slate-400 lg:block">
                {t('people.defaultScope')}
              </p>
            </div>
            <div className="hidden pixel-corners border border-accent/35 bg-accent/10 px-3 py-2 text-xs leading-5 text-slate-300 lg:block">
              <p>
                {t('people.currentResults')} <span className="font-display text-base text-white">{loading ? '...' : loadError ? '—' : peoplePage.total}</span> {t('people.recordsUnit')}
              </p>
              <p className="mt-1 text-slate-400">{t('people.sortHint')}</p>
            </div>
          </div>

          {loading ? (
            <div className="pixel-corners border border-line/70 bg-bg/35 px-4 py-8 text-center text-sm text-slate-300">
              {t('people.loading')}
            </div>
          ) : loadError ? (
            <div role="alert" className="pixel-corners border border-arcadePink/55 bg-arcadePink/10 px-4 py-8 text-center text-sm text-slate-200">
              <p>{t('people.loadError')}</p>
              <button
                type="button"
                onClick={() => setRequestVersion((value) => value + 1)}
                className="mt-4 pixel-corners border border-accent/70 bg-accent/15 px-4 py-2 text-sm text-accent transition hover:bg-accent/25 hover:text-white"
              >
                {t('people.retry')}
              </button>
            </div>
          ) : people.length > 0 ? (
            <div className="overflow-hidden pixel-corners border border-line/70">
              <div className="grid grid-cols-[56px_minmax(140px,1fr)_minmax(110px,0.7fr)_minmax(105px,0.75fr)_minmax(120px,0.8fr)_80px] gap-3 border-b border-line/70 bg-panelAlt/55 px-3 py-2 text-xs uppercase tracking-[0.18em] text-slate-500 max-lg:hidden">
                <span className="col-span-2">{t('people.name')}</span>
                <span>{t('people.party')}</span>
                <span>{t('people.role')}</span>
                <span>{t('people.region')}</span>
                <span>{t('people.status')}</span>
              </div>
              <div className="divide-y divide-line/60">
                {people.map((person) => {
                  const theme = partyTheme[toPartyThemeKey(person.party)];
                  const sprite = pickPersonCandidateSprite(person.person_id);
                  const position = getPersonDisplayPosition(person);
                  const mobilePosition = getPersonDisplayPosition(person, person.role_label);
                  const mobileRegion = person.region_name && !mobilePosition.includes(person.region_name)
                    ? person.region_name
                    : null;
                  const mobileDistrict = person.district && !mobilePosition.includes(person.district) && !mobileRegion?.includes(person.district)
                    ? person.district
                    : null;
                  return (
                    <Link
                      key={person.person_id}
                      to={personPath(person.person_id) + (feedbackMode ? '#person-feedback' : '')}
                      className="archive-person-row grid grid-cols-[3.75rem_minmax(0,1fr)] items-center gap-3 px-3 py-2.5 transition hover:bg-accent/8 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-accent/35 lg:grid-cols-[56px_minmax(140px,1fr)_minmax(110px,0.7fr)_minmax(105px,0.75fr)_minmax(120px,0.8fr)_80px] lg:items-center lg:py-3"
                    >
                      <div aria-hidden="true" className="archive-people-portrait relative grid h-[4rem] w-[3.5rem] place-items-center rounded bg-panelAlt/35">
                        <svg viewBox="0 0 24 24" className="size-6 fill-current text-slate-400" focusable="false">
                          <path d="M9 4h6v2h2v6h-2v2H9v-2H7V6h2zm-4 15v-3h14v3h2v2H3v-2z" />
                        </svg>
                        {sprite ? (
                          <picture>
                            <img src={sprite}
                              alt=""
                              width={48}
                              height={48}
                              loading="lazy"
                              decoding="async"
                              className="absolute inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)] rounded bg-panelAlt object-contain [image-rendering:pixelated]"
                              onError={(event) => { event.currentTarget.classList.add('hidden'); }}
                            />
                          </picture>
                        ) : null}
                      </div>
                      <div className="min-w-0 max-lg:space-y-1 lg:contents">
                        <div className="min-w-0">
                          <p className="break-words font-display text-base leading-tight text-white lg:truncate lg:text-lg lg:leading-7">{person.name}</p>
                          <p className="hidden truncate text-xs text-slate-500 lg:mt-1 lg:block">{position}</p>
                          <p className="mt-1 break-words text-xs leading-snug text-slate-300 lg:hidden">
                            {[mobilePosition, mobileRegion, mobileDistrict].filter(Boolean).join('・')}
                          </p>
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 lg:block">
                          <span
                            className="theme-party-chip pixel-corners inline-block max-w-full truncate border px-2 py-0.5 text-xs lg:py-1"
                            style={{ borderColor: theme.accent, backgroundColor: `${theme.primary}33`, color: theme.text }}
                          >
                            {normalizePartyLabel(person.party)}
                          </span>
                          <span className={person.status === 'current' ? 'text-xs text-signal lg:hidden' : 'text-xs text-slate-400 lg:hidden'}>
                            {person.status_label}
                          </span>
                        </div>
                      </div>
                      <p className="hidden min-w-0 truncate text-sm text-slate-300 lg:block">{person.role_label}</p>
                      <p className="hidden min-w-0 truncate text-sm text-slate-300 lg:block">{person.region_name ?? person.district ?? t('people.noRegion')}</p>
                      <p className={person.status === 'current' ? 'hidden text-sm text-signal lg:block' : 'hidden text-sm text-slate-400 lg:block'}>
                        {person.status_label}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="pixel-corners border border-line/70 bg-bg/35 px-4 py-8 text-center text-sm text-slate-300">
              {t('people.noResults')}
            </div>
          )}

          {!loading && !loadError && peoplePage.total > PAGE_SIZE ? (
            <div className="mt-4 flex flex-col gap-3 border-t border-line/60 pt-4 text-sm text-slate-300 sm:flex-row sm:items-center sm:justify-between">
              <p>
                {t('people.showing', { start: pageStart + 1, end: pageStart + people.length, total: peoplePage.total })}
              </p>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => updatePage(1)}
                  disabled={currentPage <= 1}
                  className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs uppercase tracking-[0.16em] text-slate-300 transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t('people.first')}
                </button>
                <button
                  type="button"
                  onClick={() => updatePage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs uppercase tracking-[0.16em] text-slate-300 transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t('people.previous')}
                </button>
                {visiblePageNumbers.map((pageNumber) => (
                  <button
                    key={pageNumber}
                    type="button"
                    onClick={() => updatePage(pageNumber)}
                    aria-current={pageNumber === currentPage ? 'page' : undefined}
                    className={
                      pageNumber === currentPage
                        ? 'pixel-corners border border-accent bg-accent/20 px-3 py-2 text-xs text-white'
                        : 'pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs text-slate-300 transition hover:border-accent/55 hover:text-white'
                    }
                  >
                    {pageNumber}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => updatePage(currentPage + 1)}
                  disabled={currentPage >= pageCount}
                  className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs uppercase tracking-[0.16em] text-slate-300 transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t('people.next')}
                </button>
                <button
                  type="button"
                  onClick={() => updatePage(pageCount)}
                  disabled={currentPage >= pageCount}
                  className="pixel-corners border border-line/70 bg-bg/35 px-3 py-2 text-xs uppercase tracking-[0.16em] text-slate-300 transition hover:border-accent/55 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {t('people.last')}
                </button>
              </div>
            </div>
          ) : null}
        </PixelFrame>
      </div>
    </AppShell>
  );
}
