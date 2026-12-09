import { isOpenVotingDate, isVotingStatus } from './electionTiming.ts';
import { isCurrentCountyRegion } from './countyRegions.ts';
import type { StageRegionNode } from '../types/stageMap.ts';
import type { HomePageData, UpcomingRace } from './publicDataProvider.ts';

export function isNationalUpcomingRace(race: UpcomingRace) {
  const hasNationalRegion = [race.regionId, race.region].some((value) => /^(?:region-)?(?:taiwan|nationwide|national|全國|臺灣|台灣)$/i.test(value.trim()));
  return race.raceType === 'president'
    || race.raceType === 'vice_president'
    || race.raceType === 'party_list_legislator'
    || race.raceType === 'indigenous'
    || hasNationalRegion;
}

function localRacePriority(race: UpcomingRace) {
  if (['municipality_mayor', 'county_mayor', 'local_chief'].includes(race.raceType)) return 0;
  if (['city_councilor', 'county_councilor', 'councilor_district'].includes(race.raceType)) return 1;
  return 2;
}

export function selectHomeRegionId(regions: Pick<StageRegionNode, 'id' | 'label' | 'level'>[], requestedRegionId: string | null) {
  if (requestedRegionId === 'national') return null;
  return requestedRegionId && regions.some((region) => region.id === requestedRegionId && isCurrentCountyRegion(region))
    ? requestedRegionId
    : null;
}

export function selectHomeRelatedRaces(
  homeData: Pick<HomePageData, 'stageRegions' | 'upcomingRaces'>,
  selectedRegionId: string | null,
  now = new Date(),
) {
  const upcomingRaces = homeData.upcomingRaces.filter((race) => isVotingStatus(race.status) && isOpenVotingDate(race.date, now)
    // District races need an official registered-area cycle, not a county-wide fallback.
    && !['legislator', 'legislative_district'].includes(race.raceType));
  if (!selectedRegionId) return upcomingRaces.filter(isNationalUpcomingRace);

  const region = homeData.stageRegions.find((item) => (
    item.id === selectedRegionId || item.publicRegionId === selectedRegionId
  ));
  const regionKeys = new Set([
    selectedRegionId,
    region?.id,
    region?.publicRegionId,
  ].filter((key): key is string => Boolean(key)));

  return upcomingRaces
    .filter((race) => regionKeys.has(race.regionId) || isNationalUpcomingRace(race))
    .sort((left, right) => left.date.localeCompare(right.date) || localRacePriority(left) - localRacePriority(right));
}
