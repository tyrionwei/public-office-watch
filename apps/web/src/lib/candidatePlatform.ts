import type { PublicPersonClaim } from '../types/publicViews';
import { splitPlatformContent } from './contentItems.ts';

type ElectionContext = {
  candidateId: string | null;
  raceId: string | null;
};

function normalizePlatformItem(value: string) {
  return value
    .normalize('NFC')
    .replace(/[\uE000-\uF8FF]/gu, '')
    .replace(/[。．]\s*[：:]/gu, '：')
    .trim();
}

function electionContext(claim: PublicPersonClaim): ElectionContext | null {
  const value = claim.claim_json.electionContext;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const context = value as Record<string, unknown>;
  return {
    candidateId: typeof context.candidateId === 'string' ? context.candidateId : null,
    raceId: typeof context.raceId === 'string' ? context.raceId : null,
  };
}

export function platformClaimsForCandidate(
  claims: PublicPersonClaim[],
  candidateId: string,
  raceId: string,
) {
  return claims.filter((claim) => {
    if (claim.claim_type !== 'platform') return false;
    if (claim.candidate_id) return claim.candidate_id === candidateId;
    const context = electionContext(claim);
    if (!context) return false;
    if (context.candidateId) return context.candidateId === candidateId;
    return context.raceId === raceId;
  });
}

export function platformItemsForClaim(claim: PublicPersonClaim) {
  const contentSplit = claim.claim_json.contentSplit;
  const reviewStatus = contentSplit !== null && typeof contentSplit === 'object'
    ? (contentSplit as { reviewStatus?: unknown }).reviewStatus
    : undefined;
  if (reviewStatus !== undefined && reviewStatus !== 'reviewed' && reviewStatus !== 'auto_approved') return [];

  const storedItems = Array.isArray(claim.claim_json.items)
    ? claim.claim_json.items
      .map((item) => typeof item === 'string' ? normalizePlatformItem(item) : '')
      .filter(Boolean)
    : [];
  if (storedItems.length > 0) return Array.from(new Set(storedItems));
  if (reviewStatus === 'reviewed') return [];

  const platformText = typeof claim.claim_json.platformText === 'string'
    ? claim.claim_json.platformText
    : claim.claim_value;
  const parsed = splitPlatformContent(platformText);
  if (parsed.reviewStatus !== 'auto_approved') return [];
  return parsed.items.map(normalizePlatformItem).filter(Boolean);
}

export function platformItemsForCandidate(
  claims: PublicPersonClaim[],
  candidateId: string,
  raceId: string,
) {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const item of platformClaimsForCandidate(claims, candidateId, raceId)
    .flatMap(platformItemsForClaim)) {
    const key = item.replace(/\s+/gu, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

function officialBulletinOfClaim(
  claim: PublicPersonClaim,
  candidateId: string,
  raceId: string,
): { text: string; sourceUrl: string } | null {
  const context = electionContext(claim);
  const source = claim.claim_json.sourceDocument;
  const url = claim.source_url;
  // The anonymous profile RPC omits candidate_id. A reviewed bulletin must still
  // carry both election identifiers; a conflicting explicit ID is never accepted.
  if ((claim.candidate_id != null && claim.candidate_id !== candidateId)
      || context?.candidateId !== candidateId || context.raceId !== raceId
      || !source || typeof source !== 'object' || Array.isArray(source) || !url
      || !/^https:\/\/(?:(?:ee)?bulletin|web)\.cec\.gov\.tw\//i.test(url)) return null;
  const document = source as Record<string, unknown>;
  if (document.transcriptionStatus !== 'reviewed_full_text' || document.url !== url
      || typeof document.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(document.sha256)
      || !['number', 'string'].includes(typeof document.page) || !String(document.page).trim()) return null;
  return claim.claim_value?.trim() ? { text: claim.claim_value.trim(), sourceUrl: url } : null;
}


function verifiedBulletins(claims: PublicPersonClaim[], candidateId: string, raceId: string) {
  return claims.flatMap((claim) => {
    const bulletin = officialBulletinOfClaim(claim, candidateId, raceId);
    return bulletin ? [{ claim, bulletin }] : [];
  });
}

export function officialBulletinTextForComparison(claims: PublicPersonClaim[], candidateId: string, raceId: string) {
  const official = verifiedBulletins(platformClaimsForCandidate(claims, candidateId, raceId), candidateId, raceId);
  return official.length === 1 ? official[0].bulletin : null;
}

export function platformContentForComparison(claims: PublicPersonClaim[], candidateId: string, raceId: string) {
  const scoped = platformClaimsForCandidate(claims, candidateId, raceId);
  const official = verifiedBulletins(scoped, candidateId, raceId);
  if (official.length === 1) {
    const { claim, bulletin } = official[0];
    // Keep comparison on this election's gazette. Do not turn unreviewed
    // free text into items or borrow party items if the gazette is unsplit.
    const items = Array.isArray(claim.claim_json.items) && claim.claim_json.items.some((item) => typeof item === 'string' && normalizePlatformItem(item))
      ? platformItemsForClaim(claim) : [];
    return { items, bulletin: items.length ? null : bulletin, sourceUrl: bulletin.sourceUrl, versionConflict: false };
  }
  if (scoped.length > 1) return { items: [], bulletin: null, sourceUrl: null, versionConflict: true };
  return { items: scoped.flatMap(platformItemsForClaim), bulletin: null, sourceUrl: null, versionConflict: false };
}
