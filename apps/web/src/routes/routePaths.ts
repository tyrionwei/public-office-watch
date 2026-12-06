export function homePath() {
  return '/';
}

export function regionPath(regionId: string) {
  return `/regions/${regionId}`;
}

export function electionsPath() {
  return '/elections';
}

export function electionPath(electionId: string) {
  return `/elections/${electionId}`;
}

export function electionEventPath(eventKey: string) {
  return `/elections/events/${eventKey}`;
}

export function racePath(raceId: string) {
  return `/elections/races/${raceId}`;
}

export function peoplePath(searchParams?: URLSearchParams | Record<string, string | null | undefined>) {
  if (!searchParams) {
    return '/people';
  }

  const params = searchParams instanceof URLSearchParams ? searchParams : new URLSearchParams();

  if (!(searchParams instanceof URLSearchParams)) {
    Object.entries(searchParams).forEach(([key, value]) => {
      if (value) {
        params.set(key, value);
      }
    });
  }

  const query = params.toString();
  return query ? `/people?${query}` : '/people';
}

export function personPath(personId: string) {
  return `/people/${personId}`;
}

export function partiesPath() {
  return '/parties';
}

export function partyPath(partySlug: string) {
  return `/parties/${partySlug}`;
}

export function dataGuidancePath() {
  return '/data-guidance';
}

export function aboutPath() {
  return '/about';
}

export function supportPath() {
  return '/support';
}

export function updatesPath() {
  return '/updates';
}

export function internalReviewQueuePath() {
  return '/internal/review-queue';
}

export function internalDataProgressPath() {
  return '/internal/data-progress';
}

export function internalChatAdminPath() {
  return '/internal/chat-admin';
}

export function internalUpdateAdminPath() {
  return '/internal/update-admin';
}

export function internalFeedbackAdminPath() { return "/internal/feedback-admin"; }

export const officialLocalResultsPath = '/elections/2026-results';

export function propertyDisclosuresPath() { return '/asset-disclosures'; }
