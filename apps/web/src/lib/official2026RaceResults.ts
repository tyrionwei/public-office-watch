import { correctedRaceResult } from '../data/officialRecountNotices';
import type { OfficialRaceResult } from './officialRaceResult';

const counties = import.meta.glob<Record<string, OfficialRaceResult>>('../data/cec2026RaceResults/*.json', { import: 'default' });

export async function loadOfficial2026RaceResult(mappingId: string, countyCode: string) {
  const load = counties[`../data/cec2026RaceResults/${countyCode}.json`];
  return correctedRaceResult(mappingId, load ? (await load())[mappingId] ?? null : null);
}
