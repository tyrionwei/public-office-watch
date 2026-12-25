import data from '../data/reviewed-wu-pledge-evidence.json' with { type: 'json' };
import { validReviewedBillGroups, groupedReviewedLinks, type ReviewedPledgeLink, type ReviewedBillGroup } from './reviewedPledgeBillSchema.ts';
import type { PublicPersonClaim } from '../types/publicViews';

const exactStrings = (actual: unknown, expected: readonly string[]): boolean =>
  Array.isArray(actual) && actual.length === expected.length
    && expected.every((value, index) => actual[index] === value);
const obj = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;

// This is a narrowly reviewed pilot, not semantic or title matching.
export function reviewedPledgeClaimMatches(claim: PublicPersonClaim, displayed: string[]): boolean {
  if (claim.claim_type !== 'platform' || claim.person_id !== data.personId || claim.claim_id !== data.claimId
      || (claim.candidate_id != null && claim.candidate_id !== data.candidateId)
      || claim.source_url !== data.cecUrl) return false;
  const c = obj(claim.claim_json), e = obj(c?.electionContext), d = obj(c?.sourceDocument), split = obj(c?.contentSplit);
  return e?.candidateId === data.candidateId && e?.raceId === data.raceId && e?.electionId === data.electionId
    && d?.url === data.cecUrl && d.sha256 === data.cecSha256 && d.page === data.cecPage
    && split?.reviewStatus === 'reviewed'
    && claim.claim_value === data.originalText && c?.platformText === data.originalText
    && exactStrings(c?.items, data.rawItems) && exactStrings(displayed, data.rawItems);
}
export function reviewedPledgeDisplayMatches(displayed: string[]): boolean {
  return exactStrings(displayed, data.rawItems);
}
const links=data.links as ReviewedPledgeLink[],groups=data.groups as ReviewedBillGroup[];
export const reviewedPledgeLinks = (ordinal: number) => links.filter(l => l.n === ordinal);
export const reviewedPledgeGroups = (ordinal:number)=>groupedReviewedLinks(ordinal,links,groups);
export type { ReviewedPledgeLink } from './reviewedPledgeBillSchema.ts';

export function reviewedActionBindingsMatch(payload: unknown): boolean {
  const p = obj(payload);
  if (p?.personId !== data.personId || p.term !== 11 || p.session !== 6
      || !Array.isArray(p.speeches) || !Array.isArray(p.bills)) return false;
  if(!validReviewedBillGroups(links,groups)) return false;
  return links.every(l => {
    if (l.kind === 'speech') {
      const rows = p.speeches as Record<string, unknown>[];
      const matches = rows.filter(r => r?.eventId === l.id);
      return matches.length === 1 && matches[0].rawName === '吳沛憶' && matches[0].video === l.videoUrl
        && matches[0].officialSpeechRecord === l.recordUrl && matches[0].date === l.date
        && matches[0].timeStart === l.timeStart && matches[0].timeEnd === l.timeEnd;
    }
    const rows = p.bills as Record<string, unknown>[];
    const matches = rows.filter(r => r?.billNo === l.id);
    return matches.length === 1 && matches[0].officialName === '吳沛憶' && matches[0].role === l.role
      && matches[0].originalPdf === l.originalPdf && matches[0].originalDoc === l.originalDoc && matches[0].statusAtRetrieval === l.status
      && matches[0].statusRetrievalDate === l.statusDate && matches[0].proposalFilingDate === null
      && (matches[0].originalPrintedDate === null ? l.printedDateSourceUrl === l.originalPdf+'#page='+l.printedDateSourcePage && l.printedDateSourceSha256 === l.roleSourceSha256 : matches[0].originalPrintedDate === l.printedDate);
  });
}
