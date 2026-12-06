/// <reference types="vite/client" />

declare module 'virtual:pow-gazette-races' {
  export function loadReleaseGazetteRace(
    key: string,
    raceId: string,
  ): Promise<import('./types/releaseGazette').ReleaseGazetteRace | null>;
}
