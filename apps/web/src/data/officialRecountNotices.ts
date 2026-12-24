import type { OfficialRaceResult, OfficialVoteRow } from '../lib/officialRaceResult.ts';

export const recountDeterminationNotice = {
  url: 'https://web.cec.gov.tw/central/article/66717',
  issuedOn: '2026-12-18',
  documentNumber: '中選會第631次委員會議',
} as const;

// All 17 candidate totals from the CEC's December 18 determination.
// Winner flags are unchanged; determine rates from the full valid-vote roster,
// not from the old polling station or turnout figures.
export const recountVotes: Readonly<Record<string, readonly (readonly [number, string, number, boolean])[]>> = {
  '2026-10009-mayor': [
    [1, '吳炳輝', 3110, false], [2, '張嘉郡', 178188, false],
    [3, '劉建國', 178338, true], [4, '林佳瑜', 2814, false],
  ],
  '2026-10015-mayor': [
    [1, '魏嘉賢', 41006, false], [2, '張峻', 62548, false],
    [3, '游淑貞', 62786, true], [4, '羅佩秦', 621, false],
  ],
  '2026-66000-councilor-4': [
    [1, '黃朝淵', 5139, false], [2, '連佳振', 9791, false],
    [3, '蔡怡萱', 22816, true], [4, '邱愛珊', 18428, true],
    [5, '劉和豐', 216, false], [6, '連小華', 13348, true],
    [7, '謝志忠', 24644, true], [8, '王朝坤', 11068, false],
    [9, '陳本添', 11383, true],
  ],
};

export const hualienOriginalNotice = {
  url: 'https://web.cec.gov.tw/api/file/75e342d7-567e-48b9-bf11-bf9bf690df09.pdf#page=2',
  issuedOn: '2026-12-04',
  documentNumber: '中選務字第1153150417號',
} as const;

export const hualienWinner = [
  3, '游淑貞',
  'https://eebulletin.cec.gov.tw/115/15%E8%8A%B1%E8%93%AE%E7%B8%A3/01%E7%B8%A3%E9%95%B7/%E8%8A%B1%E8%93%AE%E7%B8%A3%E7%B8%A3%E9%95%B7.pdf#page=1',
] as const;

// The held Hualien race was not in the December 4 local shards. Its initial
// numbers are separately available on the CEC county-head results page.
const hualienOriginal: OfficialVoteRow[] = [
  [1, '魏嘉賢', 41013, 24.51, false], [2, '張峻', 62656, 37.45, false],
  [3, '游淑貞', 63013, 37.66, true], [4, '羅佩秦', 620, 0.37, false],
];

export function correctedRaceResult(mappingId: string, original: OfficialRaceResult | null): OfficialRaceResult | null {
  const votes = recountVotes[mappingId];
  if (!votes) return original;
  const total = votes.reduce((sum, row) => sum + row[2], 0);
  return {
    source: recountDeterminationNotice.url,
    supersedes: original?.rows ?? (mappingId === '2026-10015-mayor' ? hualienOriginal : []),
    rows: votes.map(([n, name, count, elected]) => [n, name, count, Math.round(10000 * count / total) / 100, elected]),
  };
}
