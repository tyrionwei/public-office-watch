import assert from 'node:assert/strict';
import test from 'node:test';
import { selectHomeRegionId, selectHomeRelatedRaces } from '../src/lib/homeRaceSelection.ts';
import type { HomePageData, UpcomingRace } from '../src/lib/publicDataProvider.ts';

function homeData(upcomingRaces: HomePageData['upcomingRaces']): HomePageData {
  return {
    ticker: { title: '2026 地方選舉', date: '2026-11-28', electionId: 'election-1' },
    regions: [],
    stageRegions: [{
      id: 'taipei-city',
      publicRegionId: 'region-taipei',
      parentId: null,
      label: '臺北市',
      stageLabel: '臺北市',
      level: 'county_city',
      displayOrder: 1,
      isPlaceholder: false,
      note: '',
    }],
    stageRegionSummaries: [],
    upcomingRaces,
    dataPrinciples: [],
  };
}

const beforeLocalElection = new Date('2026-11-27T14:00:00Z');
const taipeiMayorRace: UpcomingRace = {
  id: 'race-taipei-mayor',
  electionId: 'election-1',
  title: '臺北市長選舉',
  region: '臺北市',
  regionId: 'region-taipei',
  date: '2026-11-28',
  status: 'upcoming' as const,
  raceType: 'municipality_mayor',
  partyTag: 'unknown',
  partyLabel: '未知',
};

const taipeiCouncilorRace: UpcomingRace = {
  ...taipeiMayorRace,
  id: 'race-taipei-councilor-1',
  title: '臺北市第1選舉區議員選舉',
  raceType: 'city_councilor',
};

test('defaults to nationwide instead of silently selecting Taipei', () => {
  const regions = homeData([]).stageRegions;
  assert.equal(selectHomeRegionId(regions, null), null);
  assert.equal(selectHomeRegionId(regions, 'national'), null);
  assert.equal(selectHomeRegionId(regions, 'missing'), null);
  assert.equal(selectHomeRegionId(regions, 'taipei-city'), 'taipei-city');
});

test('reselects home races when an initially empty snapshot finishes loading', () => {
  assert.deepEqual(selectHomeRelatedRaces(homeData([ ]), 'taipei-city', beforeLocalElection), []);
  assert.deepEqual(
    selectHomeRelatedRaces(homeData([taipeiMayorRace]), 'taipei-city', beforeLocalElection),
    [taipeiMayorRace],
  );
});

test('keeps completed races out of the restored home spotlight', () => {
  assert.deepEqual(selectHomeRelatedRaces(homeData([{ ...taipeiMayorRace, status: 'completed' }]), 'taipei-city', beforeLocalElection), []);
});

test('prefers the local chief race when published title order lists a councilor race first', () => {
  assert.deepEqual(
    selectHomeRelatedRaces(homeData([taipeiCouncilorRace, taipeiMayorRace]), 'taipei-city', beforeLocalElection),
    [taipeiMayorRace, taipeiCouncilorRace],
  );
});

test('stale announced rows do not replace the next dated election', () => {
  const future: UpcomingRace = { ...taipeiMayorRace, id: 'future', date: '2027-03-06' };
  assert.deepEqual(selectHomeRelatedRaces(homeData([taipeiMayorRace, future]), 'taipei-city', new Date('2026-11-28T08:00:00Z')), [future]);
});

test('district legislature records never leak to the national or county-wide spotlight', () => {
  const district: UpcomingRace = { ...taipeiMayorRace, raceType: 'legislative_district' };
  for (const area of [null, 'taipei-city', 'other-county']) {
    assert.deepEqual(selectHomeRelatedRaces(homeData([district]), area, beforeLocalElection), []);
  }
});

test('promotes only nationwide referendums outside their registered local scope', () => {
  const local: UpcomingRace = { ...taipeiMayorRace, id: 'local-question', raceType: 'referendum' };
  const national: UpcomingRace = { ...local, id: 'national-question', region: '全國', regionId: 'taiwan' };
  const data = homeData([local, national]);
  assert.deepEqual(selectHomeRelatedRaces(data, null, beforeLocalElection), [national]);
  assert.deepEqual(selectHomeRelatedRaces(data, 'other-county', beforeLocalElection), [national]);
  assert.deepEqual(selectHomeRelatedRaces(data, 'taipei-city', beforeLocalElection), [local, national]);
});

test('sorts a county date before prioritizing an office on the same date', () => {
  const referendum: UpcomingRace = { ...taipeiMayorRace, id: 'referendum', raceType: 'referendum', date: '2027-03-20' };
  const onSameDay = { ...taipeiCouncilorRace, date: referendum.date };
  const laterMayor = { ...taipeiMayorRace, date: '2027-12-01' };
  assert.deepEqual(selectHomeRelatedRaces(homeData([laterMayor, referendum, onSameDay]), 'taipei-city', beforeLocalElection),
    [onSameDay, referendum, laterMayor]);
});
