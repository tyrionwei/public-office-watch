import reviewed from './mobileOfficialResults20261204.json' with { type: 'json' };

import { yunlinMagistrateMappingId, yunlinMagistrateRecountNotice } from './officialRecountNotices.ts';

// Only add records reviewed against a dated official proclamation; never load provisional tallies here.
export const mobileResultEvent = { key: '2026-2026-11-28-local', year: 2026, votingDate: '2026-11-28' } as const;

type OfficialNotice = { url: string; issuedOn: string; documentNumber: string };
type Winner = {
  name: string;
  ballotNumber: number;
  personId?: string;
  platformUrl?: string;
  inauguration?: { date: string; status: 'scheduled' | 'took-office'; sourceUrl: string };
};
export type MobileOfficialResult = {
  // Join by the reviewed ballot mapping, not by name or electoral district number alone.
  mappingId: string;
  declaration?: { notice: OfficialNotice; winners: readonly Winner[] };
  recount?: OfficialNotice;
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
  ...Object.entries(reviewed).map(([mappingId, entries]) => ({
    mappingId,
    ...(mappingId === yunlinMagistrateMappingId ? { recount: yunlinMagistrateRecountNotice } : {}),
    declaration: { notice: declarationNotice, winners: entries.map(toWinner).sort((a, b) => a.ballotNumber - b.ballotNumber) },
  })),
  // Hualien magistrate is on hold for the ongoing recount. Council races are not held.
  { mappingId: '2026-10015-mayor', recount: {
    url: 'https://www.judicial.gov.tw/tw/cp-1888-1662002-91d33-1.html',
    issuedOn: '2026-12-04',
    documentNumber: '115-038',
  } },
];
