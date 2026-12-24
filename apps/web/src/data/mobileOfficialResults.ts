import reviewed from './mobileOfficialResults20261204.json' with { type: 'json' };

import { hualienOriginalNotice, hualienWinner, recountDeterminationNotice, recountVotes } from './officialRecountNotices.ts';

// Only add records reviewed against a dated official proclamation; never load provisional tallies here.
export const mobileResultEvent = { key: '2026-2026-11-28-local', year: 2026, votingDate: '2026-11-28' } as const;

type OfficialNotice = { url: string; issuedOn: string; documentNumber: string };
type Winner = {
  name: string;
  ballotNumber: number;
  personId?: string;
  platformUrl?: string;
  votes?: number;
  inauguration?: { date: string; status: 'scheduled' | 'took-office'; sourceUrl: string };
};
export type MobileOfficialResult = {
  // Join by the reviewed ballot mapping, not by name or electoral district number alone.
  mappingId: string;
  declaration?: { notice: OfficialNotice; winners: readonly Winner[] };
  // A source may have been published before this site lifts a review hold.
  declarationAvailableOn?: string;
  recount?: OfficialNotice;
  correction?: OfficialNotice;
};

// COURT progress and the CEC proclamation are separately sourced.
const declarationNotice = {
  url: 'https://web.cec.gov.tw/central/article/66572',
  issuedOn: '2026-12-04',
  documentNumber: '中選務字第1153150417號',
};
function toWinner(value: readonly (string | number)[]): Winner {
  const [ballotNumber, name, platformUrl] = value;
  if (typeof ballotNumber !== 'number' || typeof name !== 'string' || typeof platformUrl !== 'string') {
    throw new Error('Invalid reviewed winner row');
  }
  return { ballotNumber, name, platformUrl };
}
export const mobileOfficialResults: readonly MobileOfficialResult[] = [
  ...Object.entries(reviewed).map(([mappingId, entries]) => {
    const corrected = recountVotes[mappingId];
    return {
      mappingId,
      ...(corrected ? { correction: recountDeterminationNotice } : {}),
      declaration: {
        notice: declarationNotice,
        winners: entries.map(toWinner).map(winner => ({
          ...winner,
          votes: corrected?.find(row => row[0] === winner.ballotNumber && row[1] === winner.name && row[3])?.[2],
        })).sort((a, b) => a.ballotNumber - b.ballotNumber),
      },
    };
  }),
  { mappingId: '2026-10015-mayor', declarationAvailableOn: recountDeterminationNotice.issuedOn, correction: recountDeterminationNotice, declaration: {
    notice: hualienOriginalNotice,
    winners: [{ ...toWinner(hualienWinner), votes: recountVotes['2026-10015-mayor'].find(row => row[0] === 3)?.[2] }],
  } },
];
