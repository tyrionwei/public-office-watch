import type { PublicCandidate } from '../types/publicViews';

export type OfficialVoteRow = [number, string, number, number, boolean];
export type OfficialRaceResult = { source: string; sha256: string; rows: OfficialVoteRow[] };

const nameKey = (name: string) => name.normalize('NFC').replace(/[\s\u3000]/gu, '');

function candidateMatchesOfficialName(candidateName: string, row: OfficialVoteRow, source: string) {
  return nameKey(candidateName) === nameKey(row[1])
    // POW's registration-only row omits the Latin spelling shown by the CEC.
    || (source === 'https://vote.cec.gov.tw/2026-local/zh-TW/T3/10007100000000000.html'
      && row[0] === 5 && row[1] === '王昌智 Mac Lunai' && nameKey(candidateName) === '王昌智');
}

export function applyOfficialRaceResult(candidates: PublicCandidate[], result: OfficialRaceResult | null) {
  if (!result) return { candidates, unmatched: [], resultsConflict: false };
  const matched = new Set<OfficialVoteRow>();
  let resultsConflict = false;
  const merged = candidates.map((candidate) => {
    const number = candidate.candidate_no?.trim() ?? '';
    if (number && !/^\d+$/u.test(number)) return candidate;
    const sameName = result.rows.filter((row) => candidateMatchesOfficialName(candidate.person_name, row, result.source));
    const row = number ? sameName.find(([no]) => no === Number(number)) : sameName[0];
    if (!row) return candidate;
    const claimedNumber = candidates.filter((entry) =>
      /^\d+$/u.test(entry.candidate_no?.trim() ?? '') && Number(entry.candidate_no) === row[0]);
    if (number) {
      if (claimedNumber.length !== 1) return candidate;
    } else {
      // Official number may fill a blank only for an exact one-to-one name
      // match within this already verified race, with no competing number.
      if (sameName.length !== 1 || claimedNumber.length > 0
        || candidates.filter((entry) => candidateMatchesOfficialName(entry.person_name, row, result.source)).length !== 1) return candidate;
    }
    const [, , votes, rate, elected] = row;
    const outcome = elected ? 'elected' as const : 'not_elected' as const;
    // A subsequently verified result takes precedence over this dated snapshot.
    if ((candidate.vote_count !== null && candidate.vote_count !== votes)
      || (candidate.vote_rate !== null && Math.abs(candidate.vote_rate - rate) > 0.005001)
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
      vote_count: candidate.vote_count ?? votes,
      vote_rate: candidate.vote_rate ?? rate,
      is_elected: elected,
      election_result: outcome,
    };
  });
  // Do not mix two versions of one race if the provider has a different result.
  return resultsConflict
    ? { candidates, unmatched: [], resultsConflict }
    : { candidates: merged, unmatched: result.rows.filter((row) => !matched.has(row)), resultsConflict };
}

export function hasPublishedCandidateOutcomes(candidates: PublicCandidate[]) {
  return candidates.length > 0 && candidates.every((candidate) =>
    candidate.is_elected !== null
    || candidate.election_result === 'elected'
    || candidate.election_result === 'not_elected'
    || candidate.registration_status === 'elected'
    || candidate.registration_status === 'not_elected');
}
