import assert from 'node:assert/strict';
import test from 'node:test';
import type { PublicPersonListItem } from '../src/types/publicViews.ts';
import type { PublishedPublicDataBridge } from '../src/lib/publishedPublicDataBridge.ts';
import { createPublishedPublicDataProvider } from '../src/lib/publishedPublicDataProvider.ts';

const person: PublicPersonListItem = {
  person_id: 'person-1',
  name: '測試市長',
  alias: null,
  gender: 'female',
  party: '測試黨',
  position: '市長',
  current_office_label: '臺北市長',
  upcoming_candidate_label: null,
  election_year: 2022,
  district: '臺北市',
  education: null,
  experience: null,
  updated_at: '2026-07-28T00:00:00Z',
  primary_photo_url: null,
  primary_photo_thumbnail_url: null,
  photo_source_name: null,
  photo_source_url: null,
  photo_license_type: null,
  photo_license_url: null,
  photo_attribution: null,
  role: 'local_chief',
  role_label: '縣市首長',
  status: 'current',
  status_label: '現任',
  display_position_label: '臺北市長',
  region_id: 'region-taipei',
  region_name: '臺北市',
  candidate_count: 1,
  external_ids: [],
  merged_person_ids: ['person-1'],
  merged_role_labels: ['縣市首長'],
  merged_candidate_count: 1,
};

function createBridge(overrides: Partial<PublishedPublicDataBridge> = {}) {
  return {
    async loadRegionDirectory() {
      return [{
        id: 'taipei',
        label: 'Taipei',
        level: 'county_city',
        parentId: null,
        publicRegionId: 'region-taipei',
        displayOrder: 1,
        stageLabel: 'TPE',
        isPlaceholder: false,
        note: 'published region',
      }];
    },
    async loadHomePageData() {
      return {
        ticker: { title: '2026 地方選舉', date: '2026-11-28', electionId: 'election-1' },
        regions: [{
          id: 'taipei',
          name: '臺北市',
          tone: '公開資料導覽區塊',
          electionName: '2026 地方選舉',
          nextVotingDate: '2026-11-28',
          upcomingRaceCount: 1,
        }],
        stageRegions: [{
          id: 'taipei',
          label: '臺北市',
          level: 'county_city',
          parentId: null,
          publicRegionId: 'region-taipei',
          displayOrder: 1,
          stageLabel: 'TPE',
          isPlaceholder: false,
          note: 'published region',
        }],
        stageRegionSummaries: [{
          regionId: 'taipei',
          label: '臺北市',
          nearestElectionName: '2026 地方選舉',
          nearestElectionDate: '2026-11-28',
          upcomingRaceCount: 1,
          sourceNote: 'published',
          boundaryNote: 'published',
        }],
        upcomingRaces: [{
          id: 'race-1',
          electionId: 'election-1',
          title: '臺北市長',
          region: '臺北市',
          regionId: 'taipei',
          date: '2026-11-28',
          status: 'upcoming',
          raceType: 'mayor',
          partyTag: 'unknown',
          partyLabel: '未知',
        }],
        dataPrinciples: ['published'],
      };
    },
    async loadRegionPageData() {
      return { region: null, summary: null, card: null, childRegions: [], relatedRaces: [] };
    },
    async loadPartyData() {
      return {
        parties: [{
          party_id: 'party-1',
          name: '測試黨',
          short_name: null,
          slug: 'test-party',
          theme_key: 'unknown',
          official_site_url: null,
          chairperson_name: null,
          registry_no: null,
          founded_date_text: null,
          filed_date_text: null,
          headquarters_address: null,
          contact_phone: null,
          status: 'active',
          source_name: null,
          source_url: null,
          updated_at: '2026-07-28T00:00:00Z',
        }],
        financeSummaries: [],
        companyContributionSummaries: [],
      };
    },
    async loadPartyDirectory() {
      return (await this.loadPartyData()).parties;
    },
    async loadElectionIndex() {
      return { elections: [], raceSummaries: [] };
    },
    async loadElectionRaceFacets() {
      return [];
    },
    async loadElectionEducationDistribution() {
      return [];
    },
    async loadElectionPartyPerformance() {
      return [];
    },
    async loadElectionRacePage() {
      return { items: [], total: 0 };
    },
    async loadRaceDetail() {
      return { race: null, election: null, candidates: [], partyAffiliations: [] };
    },
    async loadPeoplePage() {
      return { items: [person], total: 1 };
    },
    async loadPartyCandidatePage() {
      return { items: [], total: 0 };
    },
    async loadPersonFamilyLinks() {
      return [];
    },
    async loadPersonProfiles() {
      return [];
    },
    async loadLocalOfficeSummaryByRegionId(regionId: string) {
      return {
        region_id: regionId,
        region_name: '臺北市',
        chief_executive: person,
        deputies: [],
        agency_heads: [],
        councilor_party_counts: [],
        councilor_total: 0,
        data_status: [],
      };
    },
    async loadPartyOfficers() {
      return [];
    },
    async loadPartyLegalStatistics() {
      return {
        party_name: '測試黨',
        total_people: 1,
        final_conviction_people: 0,
        non_final_people: 0,
        other_record_people: 0,
        acquittal_only_people: 0,
        no_confirmed_record_people: 1,
        confirmed_record_people: 0,
        record_count: 0,
        final_conviction_records: 0,
        non_final_records: 0,
        other_records: 0,
        acquittal_records: 0,
      };
    },
    async searchPublicRecords() {
      return [];
    },
    ...overrides,
  } as PublishedPublicDataBridge;
}

test('published provider refreshes home and party snapshots atomically and caches bounded rows', async () => {
  let homeCalls = 0;
  const baseBridge = createBridge();
  const bridge = createBridge({
    async loadHomePageData() {
      homeCalls += 1;
      return baseBridge.loadHomePageData();
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  await Promise.all([assembly.refresh(), assembly.refresh()]);

  assert.equal(homeCalls, 1);
  assert.equal(assembly.provider.getHomeTicker().electionId, 'election-1');
  assert.equal(assembly.provider.getStageRegion('region-taipei')?.label, '臺北市');
  assert.equal(assembly.provider.getRelatedRacesByRegionId('taipei')[0]?.id, 'race-1');
  assert.equal(assembly.provider.getPartyBySlug('test-party')?.party_id, 'party-1');

  const page = await assembly.provider.loadPeoplePage({}, 1, 20);
  assert.equal(page.total, 1);
  assert.equal(assembly.provider.getPersonById('person-1')?.name, '測試市長');
});

test('candidate asset document reads are deduplicated, cached, and split into 128-id batches', async () => {
  const calls: string[][] = [];
  const { provider } = createPublishedPublicDataProvider(createBridge({
    async loadCandidateAssetDocuments(ids) {
      calls.push(ids);
      return ids.map((candidate_id) => ({
        candidate_id,
        document_id: `doc-${candidate_id}`,
        source_name: '2026官方申報文件',
        source_url: 'https://pdps-dec.cec.gov.tw/document.pdf',
        source_published_on: '2026-10-16',
      }));
    },
  }));
  const candidateIds = Array.from({ length: 129 }, (_, index) => `candidate-${index}`);

  const first = await provider.loadCandidateAssetDocuments([...candidateIds, candidateIds[0]]);
  const second = await provider.loadCandidateAssetDocuments(candidateIds);

  assert.equal(first.length, 129);
  assert.deepEqual(second, first);
  assert.deepEqual(calls.map((ids) => ids.length), [128, 1]);
});

test('published provider loads races for a region omitted from the bounded home race list', async () => {
  let regionCalls = 0;
  const baseBridge = createBridge();
  const bridge = createBridge({
    async loadHomePageData() {
      const home = await baseBridge.loadHomePageData();
      return { ...home, upcomingRaces: [] };
    },
    async loadRegionPageData() {
      regionCalls += 1;
      return {
        region: null,
        summary: null,
        card: null,
        childRegions: [],
        relatedRaces: [{
          id: 'race-region-1',
          electionId: 'election-1',
          title: '臺北市長',
          region: '臺北市',
          regionId: 'taipei',
          date: '2026-11-28',
          status: 'upcoming',
          raceType: 'mayor',
          partyTag: 'unknown',
          partyLabel: '未知',
        }],
      };
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  await assembly.refresh();
  assert.deepEqual(assembly.provider.getRelatedRacesByRegionId('taipei'), []);

  const [first, second] = await Promise.all([
    assembly.provider.loadRelatedRacesByRegionId('taipei'),
    assembly.provider.loadRelatedRacesByRegionId('taipei'),
  ]);

  assert.equal(regionCalls, 1);
  assert.equal(first[0]?.id, 'race-region-1');
  assert.equal(second[0]?.id, 'race-region-1');
  assert.equal(assembly.provider.getRelatedRacesByRegionId('taipei')[0]?.id, 'race-region-1');

  await assembly.provider.loadHomePageData();
  const restored = await assembly.provider.loadRelatedRacesByRegionId('taipei');

  assert.equal(regionCalls, 1);
  assert.equal(restored[0]?.id, 'race-region-1');
});

test('cached local referendum never leaks into another county or national results', async () => {
  const baseBridge = createBridge();
  const oldHome = await baseBridge.loadHomePageData();
  const national = {
    ...oldHome.upcomingRaces[0], id: 'nationwide-question', raceType: 'referendum',
    region: '全國', regionId: 'taiwan',
  };
  const local = {
    ...national, id: 'taipei-question', title: '臺北市地方公投第1案', region: '臺北市', regionId: 'taipei',
  };
  const assembly = createPublishedPublicDataProvider(createBridge({
    loadHomePageData: async () => ({ ...oldHome, upcomingRaces: [national] }),
    loadRegionPageData: async (id) => ({
      region: null, summary: null, card: null, childRegions: [], relatedRaces: id === 'taipei' ? [local] : [],
    }),
  }));
  const ids = (items: Array<{ id: string }>) => items.map(race => race.id);
  await assembly.refresh();
  assert.deepEqual(ids(await assembly.provider.loadRelatedRacesByRegionId('taipei')), [national.id, local.id]);
  assert.deepEqual(ids(await assembly.provider.loadRelatedRacesByRegionId('tainan')), [national.id]);
  assert.deepEqual(ids(assembly.provider.getRelatedRacesByRegionId('national')), [national.id]);
  assert.deepEqual(ids(await assembly.provider.loadRelatedRacesByRegionId('taipei')), [national.id, local.id]);
});

test('published provider hydrates a region opened directly before the home snapshot loads', async () => {
  const bridge = createBridge({
    async loadRegionPageData() {
      const home = await createBridge().loadHomePageData();
      return {
        region: home.stageRegions[0],
        summary: home.stageRegionSummaries[0],
        card: home.regions[0],
        childRegions: [],
        relatedRaces: home.upcomingRaces,
      };
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  assert.equal(assembly.provider.getStageRegion('taipei'), null);
  await assembly.provider.loadRelatedRacesByRegionId('taipei');

  assert.equal(assembly.provider.getStageRegion('taipei')?.label, '臺北市');
  assert.equal(assembly.provider.getRegionSummary('taipei')?.nearestElectionDate, '2026-11-28');
  assert.equal(assembly.provider.getRegionCardByStageRegionId('taipei')?.name, '臺北市');
  assert.equal(assembly.provider.getRelatedRacesByRegionId('taipei')[0]?.id, 'race-1');
});

test('published provider keeps the last complete snapshot when refresh fails and can retry', async () => {
  let fail = true;
  const baseBridge = createBridge();
  const bridge = createBridge({
    async loadHomePageData() {
      if (fail) throw new Error('home failed');
      return baseBridge.loadHomePageData();
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  await assert.rejects(() => assembly.refresh(), /home failed/);
  assert.equal(assembly.provider.getHomeTicker().electionId, null);

  fail = false;
  await assembly.refresh();
  assert.equal(assembly.provider.getHomeTicker().electionId, 'election-1');
});

test('published provider does not cache a partial home snapshot and recovers on retry', async () => {
  let homeCalls = 0;
  const baseBridge = createBridge();
  const bridge = createBridge({
    async loadHomePageData() {
      homeCalls += 1;
      const home = await baseBridge.loadHomePageData();
      return homeCalls === 1 ? { ...home, candidateLoadError: true } : home;
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  const partial = await assembly.provider.loadHomePageData();
  assert.equal(partial.candidateLoadError, true);
  assert.equal(partial.ticker.electionId, 'election-1');
  assert.equal(partial.stageRegionSummaries[0]?.nearestElectionDate, '2026-11-28');

  const recovered = await assembly.provider.loadHomePageData();
  assert.equal(recovered.candidateLoadError, undefined);
  assert.equal(recovered.ticker.electionId, 'election-1');
  assert.equal(homeCalls, 2);

  await assembly.provider.loadHomePageData();
  assert.equal(homeCalls, 2);
});
test('published provider gets the home directory from one region-scoped payload', async () => {
  let directoryCalls = 0;
  const requestedRegions: Array<string | null> = [];
  const baseBridge = createBridge();
  const bridge = createBridge({
    async loadHomePageData(regionId = null) {
      requestedRegions.push(regionId);
      return baseBridge.loadHomePageData();
    },
    async loadRegionDirectory() {
      directoryCalls += 1;
      throw new Error('homepage must not load a separate region directory');
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  const [first, second] = await Promise.all([
    assembly.provider.loadHomePageData(' taipei '),
    assembly.provider.loadHomePageData('taipei'),
  ]);

  assert.equal(first.ticker.electionId, 'election-1');
  assert.equal(second.stageRegions[0]?.publicRegionId, 'region-taipei');
  assert.deepEqual(requestedRegions, ['taipei']);
  assert.equal(directoryCalls, 0);
});
test('published provider de-duplicates identical page requests for the session cache window', async () => {
  let peopleCalls = 0;
  let partyCalls = 0;
  const bridge = createBridge({
    async loadPeoplePage() {
      peopleCalls += 1;
      return { items: [person], total: 1 };
    },
    async loadPartyDirectory() {
      partyCalls += 1;
      return [];
    },
  });
  const assembly = createPublishedPublicDataProvider(bridge);

  const [first, second] = await Promise.all([
    assembly.provider.loadPeoplePage({ party: 'test-party' }, 1, 20),
    assembly.provider.loadPeoplePage({ party: 'test-party' }, 1, 20),
  ]);
  const third = await assembly.provider.loadPeoplePage({ party: 'test-party' }, 1, 20);
  await Promise.all([
    assembly.provider.loadPartyDirectory(),
    assembly.provider.loadPartyDirectory(),
  ]);
  await assembly.provider.loadPartyDirectory();

  assert.equal(peopleCalls, 1);
  assert.equal(partyCalls, 1);
  assert.equal(first.total, 1);
  assert.equal(second.total, 1);
  assert.equal(third.total, 1);
});

test('explicit person retry bypasses a cached profile and replaces displayed data', async () => {
  let loads = 0;
  const { provider } = createPublishedPublicDataProvider(createBridge({
    async loadPersonProfiles() {
      loads += 1;
      return [{ person: { ...person, name: `版本 ${loads}` }, public_claims: [], candidate_records: [], party_affiliations: [], timeline_records: [], identity_records: [], experience_status: 'todo', contribution_status: 'todo', platform_status: 'todo', legal_record_status: 'todo', family_relation_status: 'todo' }];
    },
  }));
  await provider.loadPersonProfiles(['person-1']);
  await provider.loadPersonProfiles(['person-1']);
  assert.equal(loads, 1);
  await provider.loadPersonProfiles(['person-1'], true);
  assert.equal(loads, 2);
  assert.equal(provider.getPersonProfile('person-1')?.person.name, '版本 2');
});

test('family links deduplicate and cache four-person batches without changing profile JSON', async () => {
  const calls: string[][] = [];
  const { provider } = createPublishedPublicDataProvider(createBridge({
    async loadPersonFamilyLinks(ids) {
      calls.push(ids);
      return ids.map((person_id) => ({ claim_id: `family-${person_id}`, person_id, relative_person_id: 'relative-1', relative_name: '測試親屬' }));
    },
  }));
  const ids = ['person-1', 'person-2', 'person-3', 'person-4', 'person-5'];
  const first = await provider.loadPersonFamilyLinks([...ids, ' person-1 ', '']);
  assert.equal(first.length, 5);
  assert.deepEqual(await provider.loadPersonFamilyLinks([...ids].reverse()), first);
  assert.deepEqual(calls.map((batch) => batch.length), [4, 1]);
  assert.equal(provider.getPersonProfile('person-1'), null);
});
