import type { LegislativeProfile } from '../components/LegislativeWorkPanel';
import { pilotEvidence, pilotPersonId } from '../data/legislativePledgePilot.ts';
import type { PilotEvidence } from '../data/legislativePledgePilot.ts';

const recordedKinds = ['attendance', 'votes', 'consentVotes', 'oral', 'written'] as const;
export type TimelineKind = (typeof recordedKinds)[number] | 'preparatory' | 'proposal' | 'context';
export type TimelineEvent = {
  id: string; kind: TimelineKind; title: string; session: string | null;
  source: string; dates: string[]; time?: string; meeting?: number; status?: string;
  choice?: string; decisionAxis?: 'maintain_resolution'; video?: string; reply?: string; evidence?: PilotEvidence;
};
function officialClipId(value?: string) {
  return value?.match(/^https:\/\/ivod\.ly\.gov\.tw\/(?:Play\/Clip\/(?:1M|300K)|Demand\/Speech)\/(\d+)\/?$/i)?.[1];
}
export function buildLegislativeTimeline(profile: LegislativeProfile): TimelineEvent[] {
  const rows: TimelineEvent[] = Object.entries(profile.sessions).flatMap(([session, records]) =>
    recordedKinds.flatMap(kind => records[kind].map((row, i) => ({
      ...row, id: session + ':' + kind + ':' + i, kind, session,
      dates: row.dates?.length ? [...row.dates].sort() : row.date ? [row.date] : [],
    }))),
  );
  for (const [i, row] of (profile.preparatory ?? []).entries()) {
    rows.push({ ...row, id: 'prep:' + i, kind: 'preparatory', session: null, dates: row.dates?.length ? [...row.dates].sort() : row.date ? [row.date] : [] });
  }
  if (profile.personId === pilotPersonId) {
    for (const evidence of pilotEvidence) {
      // An IVOD clip is a stable identity. Never merge by wording, person name, or date alone.
      const existing = evidence.video && rows.find(row => row.kind === 'oral' && row.session === evidence.session
        && row.dates.includes(evidence.date) && officialClipId(row.video) === officialClipId(evidence.video));
      if (existing) {
        existing.evidence = evidence;
      } else {
        rows.push({ ...evidence, dates: [evidence.date], evidence });
      }
    }
  }
  return rows.sort((a, b) => {
    const ad = a.dates[a.dates.length - 1] ?? '';
    const bd = b.dates[b.dates.length - 1] ?? '';
    return bd.localeCompare(ad) || (b.time ?? '').localeCompare(a.time ?? '')
      || Number(b.session ?? 0) - Number(a.session ?? 0) || (b.meeting ?? 0) - (a.meeting ?? 0)
      || a.id.localeCompare(b.id);
  });
}
