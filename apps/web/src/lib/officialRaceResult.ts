import { officialRaceNameAliases } from '../data/officialRaceNameAliases.ts';
import type { PublicCandidate } from '../types/publicViews';

export type OfficialVoteRow = [number, string, number, number, boolean];
export type OfficialRaceResult = { source: string; sha256?: string; rows: OfficialVoteRow[]; supersedes?: OfficialVoteRow[] };

const nameKey = (name: string) => name.normalize('NFC').replace(/[\s\u3000]/gu, '');

function candidateMatchesOfficialName(candidate: PublicCandidate, row: OfficialVoteRow, source: string) {
  const name = nameKey(candidate.person_name);
  return name === nameKey(row[1])
    || officialRaceNameAliases.some((alias) => candidate.race_id === alias.raceId
      && candidate.candidate_id === alias.candidateId && candidate.person_id === alias.personId
      && row[0] === alias.ballot && row[1] === alias.officialName && name === nameKey(alias.publishedName))
    // POW's registration-only row omits the Latin spelling shown by the CEC.
    || (source === 'https://vote.cec.gov.tw/2026-local/zh-TW/T3/10007100000000000.html'
      && row[0] === 5 && row[1] === '王昌智 Mac Lunai' && name === '王昌智');
}

function hasPublishedOutcome(candidate: PublicCandidate) {
  return candidate.is_elected !== null
    || candidate.election_result === 'elected'
    || candidate.election_result === 'not_elected'
    || candidate.registration_status === 'elected'
    || candidate.registration_status === 'not_elected';
}

export function applyOfficialRaceResult(candidates: PublicCandidate[], result: OfficialRaceResult | null) {
  if (!result) return { candidates, unmatched: [], resultsConflict: false };
  const matched = new Set<OfficialVoteRow>();
  let resultsConflict = false;
  const merged = candidates.map((candidate) => {
    const unmatchedCandidate = () => {
      // Even an unlinked record can carry a newer result; do not assume the
      // old official winner count is compatible with that record.
      if (candidate.vote_count !== null || candidate.vote_rate !== null || hasPublishedOutcome(candidate)) resultsConflict = true;
      return candidate;
    };
    const number = candidate.candidate_no?.trim() ?? '';
    if (number && !/^\d+$/u.test(number)) return unmatchedCandidate();
    const sameName = result.rows.filter((row) => candidateMatchesOfficialName(candidate, row, result.source));
    const row = number ? sameName.find(([no]) => no === Number(number)) : sameName[0];
    if (!row) return unmatchedCandidate();
    const claimedNumber = candidates.filter((entry) =>
      /^\d+$/u.test(entry.candidate_no?.trim() ?? '') && Number(entry.candidate_no) === row[0]);
    if (number) {
      if (claimedNumber.length !== 1) return unmatchedCandidate();
    } else {
      // Only a unique candidate with no competing number may inherit a blank.
      if (sameName.length !== 1 || claimedNumber.length > 0
        || candidates.filter((entry) => candidateMatchesOfficialName(entry, row, result.source)).length !== 1) return unmatchedCandidate();
    }
    const [, , votes, rate, elected] = row;
    const outcome = elected ? 'elected' as const : 'not_elected' as const;
    // A recount may replace only the exact prior official values for this
    // candidate, not an unknown or subsequently verified result.
    const prior = result.supersedes?.find(entry => entry[0] === row[0]
      && nameKey(entry[1]) === nameKey(row[1]) && entry[4] === elected);
    const rateMatches = (right: number) => candidate.vote_rate !== null && Math.abs(candidate.vote_rate - right) <= 0.005001;
    const correctedOrMissing = (candidate.vote_count === null || candidate.vote_count === votes)
      && (candidate.vote_rate === null || rateMatches(rate));
    const knownPrior = prior && candidate.vote_count === prior[2]
      && (candidate.vote_rate === null || rateMatches(prior[3]));
    if ((!correctedOrMissing && !knownPrior)
      || (candidate.is_elected !== null && candidate.is_elected !== elected)
      || ((candidate.election_result === 'elected' || candidate.election_result === 'not_elected') && candidate.election_result !== outcome)
      || ((candidate.registration_status === 'elected' || candidate.registration_status === 'not_elected') && candidate.registration_status !== outcome)) {
      resultsConflict = true;
      return candidate;
    }
    matched.add(row);
    return {
      ...candidate,
      candidate_no: number ? candidate.candidate_no : String(row[0]),
      vote_count: knownPrior ? votes : candidate.vote_count ?? votes,
      vote_rate: knownPrior ? rate : candidate.vote_rate ?? rate,
      is_elected: elected,
      election_result: outcome,
    };
  });
  // Do not mix versions of one race if the provider has a different result.
  return resultsConflict
    ? { candidates, unmatched: [], resultsConflict }
    : { candidates: merged, unmatched: result.rows.filter((row) => !matched.has(row)), resultsConflict };
}

export function hasPublishedCandidateOutcomes(candidates: PublicCandidate[]) {
  return candidates.length > 0 && candidates.every(hasPublishedOutcome);
}
