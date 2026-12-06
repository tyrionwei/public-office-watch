import type { PublicCandidate, PublicPersonProfile } from '../types/publicViews';
import { splitReviewedGazette } from './splitReviewedGazette.ts';

import type { ReleaseGazetteRace } from '../types/releaseGazette.ts';

export function releaseGazetteForComparison(
  race: ReleaseGazetteRace | null,
  candidate: PublicCandidate,
  profile: PublicPersonProfile | undefined,
) {
  const ballot = candidate.candidate_no;
  if (!race || candidate.race_id !== race.raceId || candidate.election_year !== 2026
      || !ballot || !/^\d+$/u.test(ballot) || !candidate.person_id
      || candidate.person_id !== profile?.person.person_id) return null;

  const linked = profile.candidate_records.filter(record =>
    record.race_id === race.raceId && record.candidate_no && Number(record.candidate_no) === Number(ballot));
  if (linked.length !== 1 || linked[0].candidate_id !== candidate.candidate_id
      || linked[0].person_id !== candidate.person_id || linked[0].election_id !== candidate.election_id) return null;

  const exactName = (value: string) => value.normalize('NFC').trim();
  const entries = race.entries.filter(entry => entry.ballot === Number(ballot));
  if (entries.length !== 1 || exactName(entries[0].name) !== exactName(candidate.person_name)
      || exactName(entries[0].name) !== exactName(linked[0].person_name)) return null;

  const entry = entries[0];
  const { gazette } = entry;
  let url: URL;
  try { url = new URL(entry.url); } catch { return null; }
  if (url.protocol !== 'https:' || !/^(?:(?:ee)?bulletin|web)\.cec\.gov\.tw$/iu.test(url.hostname)) return null;
  // The gazette URL already carries its page. The separate result page number is for the proclamation.
  const sourceUrl = url.href;

  if (gazette.kind === 'source') return { kind: gazette.kind, sourceUrl, items: [], excerpt: '', text: '' };
  if (gazette.kind === 'summary') {
    const items = gazette.items.map(([label, value]) => `${label}：${value}`);
    return { kind: gazette.kind, sourceUrl, items, excerpt: items[0] ?? '', text: '' };
  }
  const parts = gazette.kind === 'sections' ? splitReviewedGazette(gazette.body, gazette.spans) : null;
  const items = parts?.filter(part => part.kind === 'section').map(part => part.text.trim()).filter(Boolean) ?? [];
  if (!items.length) return { kind: 'text' as const, sourceUrl, items, excerpt: gazette.body.trim(), text: gazette.body };
  const excerpt = items.find(item => /^[•●▪・]|^\d+[.、．)]/u.test(item)) ?? items[0];
  return { kind: 'sections' as const, sourceUrl, items, excerpt, text: gazette.body };
}
