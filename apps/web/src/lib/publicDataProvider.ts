import type { JudicialSummarySnapshot } from './judicialSummaryDirectory';
import type { GeneralElectionAnnouncement } from './generalElection';
import type { PollingPlace } from '../types/pollingPlace';
import type { CandidateLifecycleEvent } from '../types/candidateLifecycle';
import type { RegionCard, UpcomingRace } from '../data/mockHomeData';
import type { PollComparison } from '../types/polling';
import type {
  PublicCandidate,
  PublicCandidateAssetDocument,
  PublicCompany,
  PublicElection,
  PublicElectionEducationDistribution,
  PublicElectionRaceFacet,
  PublicElectionRaceSummary,
  PublicLocalOfficeSummary,
  PublicLegislatorPartySummary,
  PublicNationalOfficeHolder,
  PublicParty,
  PublicPartyAnnualFinanceFiling,
  PublicPartyCompanyContributionCount,
  PublicPartyCompanyContributionSummary,
  PublicPartyFinanceSummary,
  PublicPartyLegalStatistics,
  PublicPartyListRaceResult,
  PublicPartyPlatformHistory,
  PublicPartyPeopleStatisticRow,
  PublicPartyOfficer,
  PublicPartyElectionPerformance,
  PublicPerson,
  PublicPersonFilters,
  PublicPersonListItem,
  PublicPersonPartyAffiliation,
  PublicPersonProfile,
  PublicPersonFamilyLink,
  PublicRace,
  PublicReferendumOption,
  PublicReferendumQuestion,
  PublicReferendumRegionResult,
  PublicUpdate,
} from '../types/publicViews';
import type { StageRegionNode, StageRegionSummary } from '../types/stageMap';

export type { UpcomingRace };

export type HomeTicker = {
  title: string;
  date: string;
  electionId: string | null;
};

export type HomeCandidateAgeGroup = 'under-40' | '40-49' | '50-59' | '60-plus';

export type HomeSeatCount = {
  party: string;
  count: number;
};

export type HomePageData = {
  candidateLoadError?: boolean;
  ticker: HomeTicker;
  generalElection?: GeneralElectionAnnouncement | null;
  regions: RegionCard[];
  stageRegions: StageRegionNode[];
  stageRegionSummaries: StageRegionSummary[];
  upcomingRaces: UpcomingRace[];
  dataPrinciples: string[];
  candidateSummaries?: HomeCandidateSummary[];
  seatDistribution?: HomeSeatCount[];
  releaseId?: string | null;
  publishedAt?: string | null;
};

export type HomeCandidateSummary = {
  candidate: PublicCandidate;
  gender: PublicPerson['gender'];
  birthDate: string | null;
  ageGroup?: HomeCandidateAgeGroup | null;
};

export type PublicSearchResultType = 'person' | 'company' | 'party' | 'election' | 'region';

export type PublicSearchResult = {
  id: string;
  type: PublicSearchResultType;
  label: string;
  title: string;
  subtitle: string;
  party?: string | null;
  href: string | null;
};

export type PublicPersonListPage = {
  items: PublicPersonListItem[];
  total: number;
};

export type PublicCandidateListPage = {
  items: PublicCandidate[];
  total: number;
};

export type PublicPartyCompanyContributionPage = {
  items: PublicPartyCompanyContributionSummary[];
  total: number;
};

export type PublicRaceListPage = {
  items: PublicRace[];
  total: number;
};

export type PublicElectionIndexData = {
  elections: PublicElection[];
  raceSummaries: PublicElectionRaceSummary[];
};

export type PublicRaceDetailData = {
  race: PublicRace | null;
  election: PublicElection | null;
  candidates: PublicCandidate[];
  partyAffiliations: PublicPersonPartyAffiliation[];
  partyListResults: PublicPartyListRaceResult[];
  referendumQuestion: PublicReferendumQuestion | null;
  referendumOptions: PublicReferendumOption[];
  referendumRegionResults: PublicReferendumRegionResult[];
};

export type PublicRaceQueryFilters = {
  raceTypes?: PublicRace['race_type'][];
  regionKey?: string;
  query?: string;
};

export type PublicJudicialDirectoryRow = {claim_id:string;person_id:string;person_name:string;source_url:string;case_number:string|null;judgment_date:string|null;case_stage:string|null;observed_at:string|null};
export type PublicJudicialPersonDirectoryRow = {person_id:string;person_name:string;record_count:number;matched_count:number;latest_judgment_date:string|null;total_people:number;total_matching_records:number};
export type PublicJudicialPersonRecordRef = {claim_id:string;person_id:string;source_url:string};
export interface PublicDataProvider {
  loadJudicialDirectory?(query:string,page:number,pageSize:number):Promise<PublicJudicialDirectoryRow[]>;
  loadJudicialPeopleSummary?():Promise<JudicialSummarySnapshot>;
  loadJudicialPeopleDirectory?(query:string,page:number,pageSize:number):Promise<PublicJudicialPersonDirectoryRow[]>;
  loadJudicialPersonRecords?(personId:string):Promise<PublicJudicialPersonRecordRef[]>;

  loadHomePageData(regionId?: string | null): Promise<HomePageData>;
  loadRegionDirectory(): Promise<StageRegionNode[]>;
  getHomeTicker(): HomeTicker;
  getHomePageData(): HomePageData;
  getRegionElectionSummaries(): RegionCard[];
  getRegionSummary(regionId: string): StageRegionSummary | null;
  getRegionCardByStageRegionId(regionId: string): RegionCard | null;
  getStageRegions(): StageRegionNode[];
  getStageRegion(regionId: string): StageRegionNode | null;
  getChildStageRegions(parentId: string): StageRegionNode[];
  getUpcomingRaces(): UpcomingRace[];
  getRelatedRacesByRegionId(regionId: string): UpcomingRace[];
  loadRelatedRacesByRegionId(regionId: string): Promise<UpcomingRace[]>;
  getElections(): PublicElection[];
  getElectionById(electionId: string): PublicElection | null;
  getRacesByElectionId(electionId: string): PublicRace[];
  getRaces(): PublicRace[];
  getRaceById(raceId: string): PublicRace | null;
  getCandidates(): PublicCandidate[];
  getCandidatesByElectionId(electionId: string): PublicCandidate[];
  getCandidatesByRaceId(raceId: string): PublicCandidate[];
  loadElectionIndex(): Promise<PublicElectionIndexData>;
  loadElectionRaceFacets(electionIds: string[]): Promise<PublicElectionRaceFacet[]>;
  loadElectionPartyPerformance(eventKey: string, electionIds: string[], filters?: PublicRaceQueryFilters): Promise<PublicPartyElectionPerformance[]>;
  loadElectionEducationDistribution(eventKey: string, electionIds: string[], filters?: PublicRaceQueryFilters): Promise<PublicElectionEducationDistribution[]>;
  loadRacesByElectionIds(electionIds: string[], filters?: PublicRaceQueryFilters): Promise<PublicRace[]>;
  loadElectionRacePage(eventKey: string, electionIds: string[], filters: PublicRaceQueryFilters, page: number, pageSize: number): Promise<PublicRaceListPage>;
  loadRaceDetail(raceId: string): Promise<PublicRaceDetailData>;
  getPollComparisonByElectionId(electionId: string): PollComparison | null;
  getPeople(): PublicPerson[];
  getPeopleByFilters(filters?: PublicPersonFilters): PublicPersonListItem[];
  loadPeoplePage(filters: PublicPersonFilters, page: number, pageSize: number): Promise<PublicPersonListPage>;
  loadPartyCandidatePage(partyName: string, page: number, pageSize: number): Promise<PublicCandidateListPage>;
  getPersonById(personId: string): PublicPerson | null;
  getPersonProfile(personId: string): PublicPersonProfile | null;
  loadPersonProfiles(personIds: string[], refresh?: boolean): Promise<PublicPersonProfile[]>;
  getLocalOfficeSummaryByRegionId(regionId: string): PublicLocalOfficeSummary;
  loadLocalOfficeSummaryByRegionId(regionId: string): Promise<PublicLocalOfficeSummary>;
  loadNationalOfficeHolders(): Promise<PublicNationalOfficeHolder[]>;
  loadCurrentLegislatorPartySummary(): Promise<PublicLegislatorPartySummary[]>;
  loadPublicUpdates(limit?: number): Promise<PublicUpdate[]>;
  getCompanies(): PublicCompany[];
  getParties(): PublicParty[];
  loadPartyDirectory(): Promise<PublicParty[]>;
  loadPartyFinanceData(): Promise<void>;
  getPartyBySlug(partySlug: string): PublicParty | null;
  loadPartyOfficers(partyId: string): Promise<PublicPartyOfficer[]>;
  loadPollingPlaces(eventKey: string, villageCode: string): Promise<PollingPlace[]>;
  loadCandidateLifecycle(candidateId: string): Promise<CandidateLifecycleEvent[]>;
  loadCandidateAssetDocuments(candidateIds: string[]): Promise<PublicCandidateAssetDocument[]>;
  loadPersonFamilyLinks(personIds: string[]): Promise<PublicPersonFamilyLink[]>;
  loadPartyPlatformHistory(partyId: string): Promise<PublicPartyPlatformHistory[]>;
  loadPartyPeopleStatistics(partyName: string): Promise<PublicPartyPeopleStatisticRow[]>;
  loadPartyLegalStatistics(partyName: string): Promise<PublicPartyLegalStatistics>;
  getPartyAnnualFinanceFilings(partyId: string): PublicPartyAnnualFinanceFiling[];
  getPartyFinanceSummaries(partyId: string): PublicPartyFinanceSummary[];
  getPartyCompanyContributionSummaries(partyId: string): PublicPartyCompanyContributionSummary[];
  loadPartyCompanyContributionCounts(): Promise<PublicPartyCompanyContributionCount[]>;
  loadPartyCompanyContributionPage(partyId: string, page: number, pageSize: number): Promise<PublicPartyCompanyContributionPage>;
  searchPublicRecords(query: string): Promise<PublicSearchResult[]>;
}
