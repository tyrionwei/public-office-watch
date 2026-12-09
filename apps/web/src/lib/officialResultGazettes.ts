import type { ReleaseGazette } from '../types/releaseGazette.ts';

type GazetteRows = Record<string, Record<string, ReleaseGazette>>;
const loads = new Map<string, Promise<GazetteRows>>();

export async function loadOfficialResultGazette(race: string, ballot: number) {
  const county = /^2026-(\d{5})-/.exec(race)?.[1];
  if (!county) throw new Error('Invalid official result race');
  let task = loads.get(county);
  if (!task) {
    task = fetch(import.meta.env.BASE_URL + 'gazettes/20261206/' + county + '.json')
      .then(async response => {
        if (!response.ok) throw new Error('Gazette not available');
        return await response.json() as GazetteRows;
      })
      .catch(error => { loads.delete(county); throw error; });
    loads.set(county, task);
  }
  const result = (await task)[race]?.[String(ballot)];
  if (!result || !['text', 'sections', 'summary'].includes(result.kind)) throw new Error('Gazette row missing');
  return result as Exclude<ReleaseGazette, { kind: 'source' }>;
}
