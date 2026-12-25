import { dataPrinciples, nextEvent, regions, upcomingRaces } from '../data/mockHomeData';
import { taiwanStageRegionNodes, taiwanStageRegionSummaries } from '../data/taiwanRegions';
import { mockPollComparisons } from '../data/mockPolling';
import {
  mockPublicCandidates,
  mockPublicCompanies,
  mockPublicElections,
  mockPublicParties,
  mockPublicPartyCompanyContributionSummaries,
  mockPublicPartyFinanceSummaries,
  mockPublicPersonClaims,
  mockPublicPersonPartyAffiliations,
  mockPublicPeople,
  mockPublicRaces,
} from '../data/mockPublicViews';
import { getRaceRegionGroup } from '../data/electionEvents';
import { compareRacesForDisplay } from '../data/electionLabels';
import { electionPath, partyPath, personPath, regionPath } from '../routes/routePaths';
import { buildElectionEducationDistribution, buildPartyElectionPerformance } from './electionStatistics.ts';
import { buildPartyLegalStatistics } from './legalStatistics.ts';
import { normalizePublishedSearchQuery } from './publicReadContracts.ts';
import { buildPartyPeopleStatistics } from './partyPeopleStatistics.ts';
import { buildLocalOfficeSummary, buildPersonListItems, buildPersonProfile, filterPersonListItems } from './personData';
import { assertPublicViewName, allowedPublicViews } from './publicViewRegistry';
import type { PublicDataProvider, PublicSearchResult } from './publicDataProvider';
import type { PublicPersonProfile, PublicUpdate } from '../types/publicViews';

const mockPublicUpdates: PublicUpdate[] = [
  {
    update_id: 'update-feed-launched',
    update_type: 'site',
    title: '公開更新動態上線',
    summary: '集中呈現本站已審核且已公開的資料新增、修正與功能變更。',
    entity_type: null,
    entity_id: null,
    entity_href: null,
    source_name: null,
    source_url: null,
    occurred_at: null,
    published_at: '2026-08-11T09:00:00+08:00',
  },
  {
    update_id: 'campaign-platform-election-scope',
    update_type: 'election',
    title: '政見改為依選舉與參選紀錄呈現',
    summary: '同一人物在不同選舉提出的政見會分開顯示，避免跨屆資料混在一起。',
    entity_type: 'election',
    entity_id: null,
    entity_href: '/elections',
    source_name: null,
    source_url: null,
    occurred_at: null,
    published_at: '2026-08-10T18:00:00+08:00',
  },
  {
    update_id: 'party-announced-candidates-2026',
    update_type: 'candidate',
    title: '補充 2026 政黨公告參選資料',
    summary: '在中選會正式公告前，依政黨公開資料標示已宣布參選或政黨推薦狀態。',
    entity_type: 'election',
    entity_id: null,
    entity_href: '/elections',
    source_name: null,
    source_url: null,
    occurred_at: null,
    published_at: '2026-08-09T18:00:00+08:00',
  },
];

const providerViews = [
  'public_home_election_ticker',
  'public_region_election_summary',
  'public_people',
  'public_companies',
  'public_regions',
  'public_elections',
  'public_election_race_summaries',
  'public_election_race_list',
  'public_races',
  'public_candidates',
  'public_person_claims',
  'public_person_party_affiliations',
  'public_parties',
  'public_party_finance_summaries',
  'public_party_company_contribution_summaries',
] as const;

export function validatePublicDataBoundary() {
  for (const viewName of providerViews) {
    assertPublicViewName(viewName);
  }

  return providerViews.every((viewName) => allowedPublicViews.includes(viewName));
}

function getBaseRegionId(regionId: string) {
  const stageRegion = taiwanStageRegionNodes.find((region) => region.id === regionId);
  return stageRegion?.publicRegionId?.replace('region-', '') ?? regionId;
}

function isNationalUpcomingRace(race: (typeof upcomingRaces)[number]) {
  return (
    race.raceType === 'president' ||
    race.raceType === 'vice_president' ||
    race.raceType === 'party_list_legislator' ||
    race.raceType === 'referendum' ||
    ['taiwan', 'region-taiwan', '全國', '臺灣', '台灣'].includes(race.regionId) ||
    ['全國', '臺灣', '台灣'].includes(race.region)
  );
}

function includesQuery(value: string | null | undefined, normalizedQuery: string) {
  return value ? normalizePublishedSearchQuery(value).includes(normalizedQuery) : false;
}

function takeResults(results: PublicSearchResult[]) {
  return results.slice(0, 12);
}

export const mockPublicDataProvider: PublicDataProvider = {
  async loadHomePageData() {
    return this.getHomePageData();
  },

  async loadRegionDirectory() {
    return taiwanStageRegionNodes;
  },

  getHomeTicker() {
    return nextEvent;
  },

  getHomePageData() {
    return {
      ticker: nextEvent,
      regions,
      stageRegions: taiwanStageRegionNodes,
      stageRegionSummaries: taiwanStageRegionSummaries,
      upcomingRaces,
      dataPrinciples,
    };
  },

  getRegionElectionSummaries() {
    return regions;
  },

  getRegionSummary(regionId: string) {
    return taiwanStageRegionSummaries.find((summary) => summary.regionId === regionId) ?? null;
  },

  getRegionCardByStageRegionId(regionId: string) {
    const baseRegionId = getBaseRegionId(regionId);
    return regions.find((region) => region.id === baseRegionId) ?? null;
  },

  getStageRegions() {
    return taiwanStageRegionNodes;
  },

  getStageRegion(regionId: string) {
    return taiwanStageRegionNodes.find((region) => region.id === regionId) ?? null;
  },

  getChildStageRegions(parentId: string) {
    return taiwanStageRegionNodes.filter((region) => region.parentId === parentId);
  },

  getUpcomingRaces() {
    return upcomingRaces;
  },

  getRelatedRacesByRegionId(regionId: string) {
    const baseRegionId = getBaseRegionId(regionId);
    return upcomingRaces.filter((race) => race.regionId === baseRegionId || isNationalUpcomingRace(race));
  },

  async loadRelatedRacesByRegionId(regionId: string) {
    return this.getRelatedRacesByRegionId(regionId);
  },

  getElections() {
    return mockPublicElections;
  },

  getElectionById(electionId: string) {
    return mockPublicElections.find((item) => item.election_id === electionId) ?? null;
  },

  getRacesByElectionId(electionId: string) {
    return mockPublicRaces.filter((race) => race.election_id === electionId);
  },

  getRaces() {
    return mockPublicRaces;
  },

  getRaceById(raceId: string) {
    return mockPublicRaces.find((race) => race.race_id === raceId) ?? null;
  },

  getCandidates() {
    return mockPublicCandidates;
  },

  getCandidatesByElectionId(electionId: string) {
    return mockPublicCandidates.filter((candidate) => candidate.election_id === electionId);
  },

  getCandidatesByRaceId(raceId: string) {
    return mockPublicCandidates.filter((candidate) => candidate.race_id === raceId);
  },

  async loadElectionIndex() {
    return {
      elections: mockPublicElections,
      raceSummaries: mockPublicElections.map((election) => {
        const electionRaces = mockPublicRaces.filter((race) => race.election_id === election.election_id);
        return {
          election_id: election.election_id,
          race_count: electionRaces.length,
          race_types: Array.from(new Set(electionRaces.map((race) => race.race_type))),
        };
      }),
    };
  },

  async loadElectionRaceFacets(electionIds: string[]) {
    const selectedIds = new Set(electionIds);
    const groups = new Map<string, { election_id: string; race_type: (typeof mockPublicRaces)[number]['race_type']; region_key: string; region_label: string; race_count: number }>();

    for (const race of mockPublicRaces.filter((item) => selectedIds.has(item.election_id))) {
      const region = getRaceRegionGroup(race);
      const key = [race.election_id, race.race_type, region.key].join(':');
      const group = groups.get(key) ?? {
        election_id: race.election_id,
        race_type: race.race_type,
        region_key: region.key,
        region_label: region.label,
        race_count: 0,
      };
      group.race_count += 1;
      groups.set(key, group);
    }

    return Array.from(groups.values());
  },

  async loadElectionEducationDistribution(_eventKey, electionIds, filters = {}) {
    return buildElectionEducationDistribution(
      mockPublicCandidates,
      mockPublicRaces,
      mockPublicPeople,
      mockPublicPersonClaims,
      electionIds,
      filters,
    );
  },
  async loadElectionPartyPerformance(_eventKey, electionIds, filters = {}) {
    return buildPartyElectionPerformance(
      mockPublicCandidates,
      mockPublicRaces,
      electionIds,
      filters,
    );
  },

  async loadRacesByElectionIds(electionIds, filters = {}) {
    const selectedIds = new Set(electionIds);
    const selectedRaceTypes = new Set(filters.raceTypes ?? []);
    const query = normalizePublishedSearchQuery(filters.query ?? '').replace(/\s/g, '');
    return mockPublicRaces.filter((race) => {
      if (!selectedIds.has(race.election_id)) return false;
      if (selectedRaceTypes.size > 0 && !selectedRaceTypes.has(race.race_type)) return false;
      if (filters.regionKey && getRaceRegionGroup(race).key !== filters.regionKey) return false;
      if (query) {
        const searchText = normalizePublishedSearchQuery(
          `${race.region_name ?? ''} ${race.title}`,
        ).replace(/\s/g, '');
        if (!searchText.includes(query)) return false;
      }
      return true;
    });
  },

  async loadElectionRacePage(_eventKey, electionIds, filters, page, pageSize) {
    const races = await this.loadRacesByElectionIds(electionIds, filters);
    const sortedRaces = races.slice().sort(compareRacesForDisplay);
    const pageStart = (page - 1) * pageSize;
    return {
      items: sortedRaces.slice(pageStart, pageStart + pageSize),
      total: sortedRaces.length,
    };
  },

  async loadRaceDetail(raceId: string) {
    const race = this.getRaceById(raceId);
    const candidates = this.getCandidatesByRaceId(raceId);
    const personIds = new Set(candidates.map((candidate) => candidate.person_id));
    return {
      race,
      election: race ? this.getElectionById(race.election_id) : null,
      candidates,
      partyAffiliations: mockPublicPersonPartyAffiliations.filter((affiliation) => personIds.has(affiliation.person_id)),
      partyListResults: [],
      referendumQuestion: null,
      referendumOptions: [],
      referendumRegionResults: [],
    };
  },

  getPollComparisonByElectionId(electionId: string) {
    return mockPollComparisons.find((comparison) => comparison.electionId === electionId) ?? null;
  },

  getPeople() {
    return mockPublicPeople;
  },

  getPeopleByFilters(filters = {}) {
    return filterPersonListItems(buildPersonListItems(mockPublicPeople, mockPublicCandidates, taiwanStageRegionNodes, mockPublicPersonClaims), filters);
  },

  async loadPeoplePage(filters, page, pageSize) {
    const items = this.getPeopleByFilters(filters);
    const pageStart = (page - 1) * pageSize;
    return {
      items: items.slice(pageStart, pageStart + pageSize),
      total: items.length,
    };
  },

  async loadPartyCandidatePage(partyName, page, pageSize) {
    const normalizedPartyName = partyName.trim().replace(/臺/g, '台');
    const activeStatuses = new Set([
      'potential',
      'party_nominee',
      'officially_announced',
      'registered',
      'qualified',
    ]);
    const items = mockPublicCandidates
      .filter((candidate) => (
        candidate.party?.replace(/臺/g, '台') === normalizedPartyName
        && activeStatuses.has(candidate.candidacy_status)
        && candidate.election_result === 'pending'
      ))
      .sort((left, right) => (
        (right.election_year ?? -1) - (left.election_year ?? -1)
        || (left.region_name ?? '').localeCompare(right.region_name ?? '', 'zh-Hant-TW')
        || left.race_title.localeCompare(right.race_title, 'zh-Hant-TW')
        || left.person_name.localeCompare(right.person_name, 'zh-Hant-TW')
      ));
    const pageStart = (page - 1) * pageSize;

    return {
      items: items.slice(pageStart, pageStart + pageSize),
      total: items.length,
    };
  },

  getPersonById(personId: string) {
    return mockPublicPeople.find((person) => person.person_id === personId) ?? null;
  },

  getPersonProfile(personId: string) {
    return buildPersonProfile(
      personId,
      mockPublicPeople,
      mockPublicCandidates,
      taiwanStageRegionNodes,
      mockPublicPersonClaims,
      mockPublicPersonPartyAffiliations,
    );
  },

  async loadPersonProfiles(personIds: string[]) {
    return personIds
      .map((personId) => this.getPersonProfile(personId))
      .filter((profile): profile is PublicPersonProfile => profile !== null);
  },

  getLocalOfficeSummaryByRegionId(regionId: string) {
    return buildLocalOfficeSummary(regionId, mockPublicPeople, mockPublicCandidates, taiwanStageRegionNodes, mockPublicPersonClaims);
  },

  async loadLocalOfficeSummaryByRegionId(regionId: string) {
    return this.getLocalOfficeSummaryByRegionId(regionId);
  },

  async loadNationalOfficeHolders() {
    return [];
  },

  async loadCurrentLegislatorPartySummary() {
    return [];
  },

  async loadPublicUpdates(limit = 50) {
    return mockPublicUpdates.slice(0, Math.max(1, Math.min(Math.trunc(limit), 50)));
  },

  getCompanies() {
    return mockPublicCompanies;
  },

  getParties() {
    return mockPublicParties;
  },

  async loadPartyDirectory() {
    return mockPublicParties;
  },

  async loadPartyFinanceData() {
    return undefined;
  },

  getPartyBySlug(partySlug: string) {
    return mockPublicParties.find((party) => party.slug === partySlug) ?? null;
  },

  async loadPartyOfficers() {
    return [];
  },

  async loadPollingPlaces() {
    return [];
  },
  async loadCandidateLifecycle() {
    return [];
  },
  async loadPersonFamilyLinks() {
    return [];
  },
  async loadCandidateAssetDocuments() {
    return [];
  },
  async loadPartyPlatformHistory() {
    return [];
  },

  async loadPartyPeopleStatistics(partyName) {
    return buildPartyPeopleStatistics(
      partyName,
      mockPublicPeople,
      mockPublicPersonClaims,
    );
  },

  async loadPartyLegalStatistics(partyName) {
    return buildPartyLegalStatistics(
      partyName,
      mockPublicPeople,
      mockPublicPersonClaims,
    );
  },

  getPartyAnnualFinanceFilings() {
    return [];
  },

  getPartyFinanceSummaries(partyId: string) {
    return mockPublicPartyFinanceSummaries.filter((summary) => summary.party_id === partyId);
  },

  getPartyCompanyContributionSummaries(partyId: string) {
    return mockPublicPartyCompanyContributionSummaries.filter((summary) => summary.party_id === partyId);
  },

  async loadPartyCompanyContributionCounts() {
    const counts = new Map<string, number>();
    for (const summary of mockPublicPartyCompanyContributionSummaries) {
      counts.set(summary.party_id, (counts.get(summary.party_id) ?? 0) + 1);
    }
    return Array.from(counts, ([party_id, contribution_count]) => ({
      party_id,
      contribution_count,
    }));
  },

  async loadPartyCompanyContributionPage(partyId: string, page: number, pageSize: number) {
    const rows = this.getPartyCompanyContributionSummaries(partyId)
      .slice()
      .sort((left, right) => right.amount_total - left.amount_total);
    const from = (Math.max(1, page) - 1) * pageSize;
    return {
      items: rows.slice(from, from + pageSize),
      total: rows.length,
    };
  },

  async searchPublicRecords(query: string) {
    const normalizedQuery = normalizePublishedSearchQuery(query);

    if (normalizedQuery.length < 2) {
      return [];
    }

    const peopleResults: PublicSearchResult[] = mockPublicPeople
      .filter((person) =>
        [person.name, person.alias, person.party, person.position, person.district].some((value) =>
          includesQuery(value, normalizedQuery),
        ),
      )
      .map((person) => ({
        id: person.person_id,
        type: 'person',
        label: '人物',
        title: person.name,
        subtitle: [person.party, person.position, person.district].filter(Boolean).join(' · ') || '公開人物資料',
        party: person.party,
        href: personPath(person.person_id),
      }));

    const companyResults: PublicSearchResult[] = mockPublicCompanies
      .filter((company) =>
        [company.name, company.unified_business_no, company.representative_name, company.address_region].some((value) =>
          includesQuery(value, normalizedQuery),
        ),
      )
      .map((company) => ({
        id: company.company_id,
        type: 'company',
        label: '公司',
        title: company.name,
        subtitle: [company.representative_name, company.address_region].filter(Boolean).join(' · ') || '公開公司資料',
        href: null,
      }));

    const partyResults: PublicSearchResult[] = mockPublicParties
      .filter((party) => [party.name, party.short_name].some((value) => includesQuery(value, normalizedQuery)))
      .map((party) => ({
        id: party.party_id,
        type: 'party',
        label: '政黨',
        title: party.name,
        subtitle: party.short_name ? `簡稱 ${party.short_name}` : '政黨與政治獻金摘要',
        href: partyPath(party.slug),
      }));

    const electionResults: PublicSearchResult[] = mockPublicElections
      .filter((election) => [election.name, election.election_type, election.status].some((value) => includesQuery(value, normalizedQuery)))
      .map((election) => ({
        id: election.election_id,
        type: 'election',
        label: '選舉',
        title: election.name,
        subtitle: [election.year?.toString(), election.voting_date, election.status].filter(Boolean).join(' · '),
        href: electionPath(election.election_id),
      }));

    const regionResults: PublicSearchResult[] = taiwanStageRegionNodes
      .filter((region) => [region.label, region.stageLabel, region.note].some((value) => includesQuery(value, normalizedQuery)))
      .sort((a,b) => Number(b.level === 'county_city' && normalizePublishedSearchQuery(b.label).startsWith(normalizedQuery)) - Number(a.level === 'county_city' && normalizePublishedSearchQuery(a.label).startsWith(normalizedQuery)))
      .slice(0,4)
      .map((region) => ({
        id: region.id,
        type: 'region',
        label: '地區',
        title: region.label,
        subtitle: region.level === 'county_city' ? '縣市地圖區域' : '公開區域導覽',
        href: regionPath(region.id),
      }));

    return takeResults([...partyResults, ...electionResults, ...regionResults, ...peopleResults, ...companyResults]);
  },
};
