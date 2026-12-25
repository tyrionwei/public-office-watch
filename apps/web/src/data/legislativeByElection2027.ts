import { isOpenVotingDate } from '../lib/electionTiming.ts';
import { taiwanRegions } from './taiwanRegions.ts';

export const legislativeByElection2027 = {
  sourceUrl: 'https://web.cec.gov.tw/central/article/66719',
  decisionDate: '2026-12-18',
  announcementDate: '2026-12-29',
  registrationStarts: '2027-01-04',
  registrationEnds: '2027-01-08',
  candidateListDate: '2027-03-02',
  votingDate: '2027-03-13',
  opensAt: '08:00',
  closesAt: '16:00',
} as const;

const constituencies = [
  ['county-66000', 7], // Taichung
  ['county-67000', 3], // Tainan
  ['county-64000', 8], // Kaohsiung
  ['county-10007', 4], // Changhua
  ['county-10009', 2], // Yunlin
  ['county-10010', 1], // Chiayi County
  ['county-10020', null], // Chiayi City
  ['county-09020', null], // Kinmen
] as const;

export function findLegislativeByElection2027(regionId: string | null | undefined, now: Date) {
  if (+now < Date.parse(legislativeByElection2027.decisionDate + 'T00:00:00+08:00')
    || !isOpenVotingDate(legislativeByElection2027.votingDate, now, legislativeByElection2027.closesAt)) return null;
  const countyId = taiwanRegions.find(region => region.slug === regionId || region.id === regionId)?.id;
  const constituency = constituencies.find(([id]) => id === countyId);
  return constituency ? { ...legislativeByElection2027, district: constituency[1] } : null;
}
