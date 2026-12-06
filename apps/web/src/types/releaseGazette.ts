export type ReleaseGazette =
  | { kind: 'source' }
  | { kind: 'text'; body: string }
  | { kind: 'sections'; body: string; spans: [number, number][] }
  | { kind: 'summary'; items: [string, string][] };

export type ReleaseGazetteRace = {
  raceId: string;
  entries: readonly { ballot: number; name: string; url: string; gazette: ReleaseGazette }[];
};
