import type { PublicCandidate, PublicPersonProfile } from '../types/publicViews';
import { splitReviewedGazette } from './splitReviewedGazette.ts';

import type { ReleaseGazetteRace } from '../types/releaseGazette.ts';

export type ComparisonGazetteState =
  | { status: 'loading' | 'unavailable'; race: null }
  | { status: 'ready'; race: ReleaseGazetteRace | null };

export function observeComparisonSources(
  profiles: Promise<PublicPersonProfile[]>,
  gazette: Promise<ReleaseGazetteRace | null>,
  handlers: {
    onProfiles: (profiles: PublicPersonProfile[]) => void;
    onProfilesError: (error: unknown) => void;
    onGazette: (state: ComparisonGazetteState) => void;
  },
) {
  let active = true;
  void profiles.then(
    (loaded) => { if (active) handlers.onProfiles(loaded); },
    (error: unknown) => { if (active) handlers.onProfilesError(error); },
  );
  void gazette.then(
    (race) => { if (active) handlers.onGazette({ status: 'ready', race }); },
    () => { if (active) handlers.onGazette({ status: 'unavailable', race: null }); },
  );
  return () => { active = false; };
}

export function releaseGazetteForComparison(
  race: ReleaseGazetteRace | null,
  candidate: PublicCandidate,
  profile: PublicPersonProfile | undefined,
  raceRoster?: readonly PublicCandidate[],
) {
  if (!race || candidate.race_id !== race.raceId || candidate.election_year !== 2026 || !candidate.person_id
      || candidate.person_id !== profile?.person.person_id) return null;

  const ballot = candidate.candidate_no || null;
  if (ballot !== null && !/^\d+$/u.test(ballot)) return null;
  const exactName = (value: string) => value.normalize('NFC').trim();
  const linkedRows = profile.candidate_records.filter(record => record.race_id === race.raceId
      && record.election_id === candidate.election_id);
  const sameTuple = linkedRows.filter(record => record.candidate_id === candidate.candidate_id
      && record.person_id === candidate.person_id);
  if (sameTuple.length !== 1) return null;
  const linked = sameTuple[0];

  const entries = race.entries.filter(entry => (ballot !== null && entry.ballot === Number(ballot))
      || entry.identity?.candidateId === candidate.candidate_id);
  if (entries.length !== 1 || race.entries.filter(entry => entry.ballot === entries[0].ballot).length !== 1) return null;
  const entry = entries[0];
  if (linkedRows.some(record => record.candidate_id !== candidate.candidate_id
      && record.candidate_no && Number(record.candidate_no) === entry.ballot)) return null;
  const exact = ballot !== null && Number(ballot) === entry.ballot && Boolean(linked.candidate_no)
      && Number(linked.candidate_no) === entry.ballot && exactName(entry.name) === exactName(candidate.person_name)
      && exactName(entry.name) === exactName(linked.person_name);
  const identity = entry.identity;
  const publishedBallotStillMatches = (value: string | null | undefined) => value
    ? /^\d+$/u.test(value) && Number(value) === entry.ballot
    : identity?.publicBallot === null;
  const rosterMatches = raceRoster?.filter(record => record.race_id === race.raceId
    && record.election_id === candidate.election_id && record.election_year === candidate.election_year);
  const rosterCanUseBallot = rosterMatches?.some(record => record.candidate_id === candidate.candidate_id
    && record.person_id === candidate.person_id)
    && !rosterMatches.some(record => (record.candidate_id !== candidate.candidate_id || record.person_id !== candidate.person_id)
      && record.candidate_no && Number(record.candidate_no) === entry.ballot);
  const verified = identity && rosterCanUseBallot && identity.raceId === race.raceId
      && identity.candidateId === candidate.candidate_id && identity.personId === candidate.person_id
      && identity.electionId === candidate.election_id && identity.officialName === entry.name
      && identity.publicName === candidate.person_name && identity.publicName === linked.person_name
      && publishedBallotStillMatches(candidate.candidate_no) && publishedBallotStillMatches(linked.candidate_no);
  if (identity ? !verified : !exact) return null;
  const { gazette } = entry;
  let url: URL;
  try { url = new URL(entry.url); } catch { return null; }
  if (url.protocol !== 'https:' || !/^(?:(?:ee)?bulletin|web)\.cec\.gov\.tw$/iu.test(url.hostname)) return null;
  // The gazette URL already carries its page. The separate result page number is for the proclamation.
  const sourceUrl = url.href;

  if (gazette.kind === 'source') return { kind: gazette.kind, sourceUrl, ballot: entry.ballot, items: [], excerpt: '', text: '' };
  if (gazette.kind === 'summary') {
    const items = gazette.items.map(([label, value]) => `${label}：${value}`);
    return { kind: gazette.kind, sourceUrl, ballot: entry.ballot, items, excerpt: '', text: '' };
  }
  const parts = gazette.kind === 'sections' ? splitReviewedGazette(gazette.body, gazette.spans) : null;
  const items = parts?.filter(part => part.kind === 'section').map(part => part.text.trim()).filter(Boolean) ?? [];
  const span = gazette.shareSpan;
  const excerpt = span && Number.isInteger(span[0]) && Number.isInteger(span[1])
    && span[0] >= 0 && span[1] > span[0] && span[1] <= gazette.body.length
    && (gazette.kind === 'text' || (parts && gazette.spans.some(([start, end]) => start <= span[0] && span[1] <= end)))
    ? gazette.body.slice(span[0], span[1]).trim()
    : '';
  if (!items.length) return { kind: 'text' as const, sourceUrl, ballot: entry.ballot, items, excerpt, text: gazette.body };
  return { kind: 'sections' as const, sourceUrl, ballot: entry.ballot, items, excerpt, text: gazette.body };
}
