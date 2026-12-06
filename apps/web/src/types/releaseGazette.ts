export type ReleaseGazette =
  | { kind: 'source' }
  | { kind: 'text'; body: string; shareSpan?: [number, number] }
  | { kind: 'sections'; body: string; spans: [number, number][]; shareSpan?: [number, number] }
  | { kind: 'summary'; items: [string, string][] };

export type ReleaseGazetteIdentity = {
  raceId: string;
  candidateId: string;
  personId: string;
  electionId: string;
  publicBallot: string | null;
  publicName: string;
  officialName: string;
};

export type ReleaseGazetteRace = {
  raceId: string;
  entries: readonly { ballot: number; name: string; url: string; gazette: ReleaseGazette; identity?: ReleaseGazetteIdentity }[];
};
