import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { ReleaseGazette, ReleaseGazetteRace } from '../src/types/releaseGazette.ts';

export const releaseGazetteVirtualId = 'virtual:pow-gazette-races';

export function buildReleaseGazetteRaceChunks(
  results: Record<string, [number, string, string, number, number][]>,
  gazettes: Record<string, Record<string, ReleaseGazette>>,
) {
  if (Object.keys(results).length !== Object.keys(gazettes).length) throw new Error('Gazette race scope differs from results.');
  return new Map(Object.entries(results).map(([key, winners]) => {
    const rows = gazettes[key];
    if (!rows || !/^2026-\d+-(?:mayor|councilor-\d+)$/u.test(key)
        || winners.length !== Object.keys(rows).length || new Set(winners.map(row => row[0])).size !== winners.length) {
      throw new Error('Invalid release gazette scope: ' + key);
    }
    const entries: ReleaseGazetteRace['entries'] = winners.map(([ballot, name, url]) => {
      if (!rows[ballot]) throw new Error('Missing release gazette entry: ' + key + ':' + ballot);
      return { ballot, name, url, gazette: rows[ballot] };
    });
    return [key, entries] as const;
  }));
}

export function releaseGazetteRaceChunksPlugin(): Plugin {
  let races: ReturnType<typeof buildReleaseGazetteRaceChunks>;
  const virtualRaceId = (key: string) => releaseGazetteVirtualId + '/pow-gazette-race-' + key + '.js';
  return {
    name: 'pow-gazette-race-chunks',
    configResolved(config) {
      const read = (file: string) => JSON.parse(readFileSync(resolve(config.root, file), 'utf8'));
      races = buildReleaseGazetteRaceChunks(
        read('src/data/mobileOfficialResults20261204.json'),
        read('src/release-data/platforms-20261206.json'),
      );
    },
    resolveId(source) {
      if (source === releaseGazetteVirtualId || source.startsWith(releaseGazetteVirtualId + '/')) return '\0' + source;
    },
    load(id) {
      if (id === '\0' + releaseGazetteVirtualId) {
        const loaders = [...races.keys()].map(key =>
          JSON.stringify(key) + ': () => import(' + JSON.stringify(virtualRaceId(key)) + ')').join(',');
        return 'const loaders = {' + loaders + '};'
          + 'export async function loadReleaseGazetteRace(key, raceId) {'
          + 'if (!Object.hasOwn(loaders, key)) return null;'
          + 'return { raceId, entries: (await loaders[key]()).default }; }';
      }
      if (id.startsWith('\0' + releaseGazetteVirtualId + '/')) {
        const key = id.slice(('\0' + releaseGazetteVirtualId + '/pow-gazette-race-').length, -3);
        const entries = races.get(key);
        if (entries) return 'export default ' + JSON.stringify(entries) + ';';
      }
    },
  };
}
