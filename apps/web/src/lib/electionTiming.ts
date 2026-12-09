const taipeiDateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function taipeiElectionDate(now = new Date()) {
  return taipeiDateFormatter.format(now);
}

const votingStatuses = new Set(['active', 'upcoming', 'announced', 'registration_open', 'candidates_announced', 'voting']);
export const isVotingStatus = (status: string) => votingStatuses.has(status);

export function hasCalendarVotingDate(date: string | null | undefined): date is string {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date;
}

export function isOpenVotingDate(date: string | null | undefined, now = new Date(), closesAt?: string) {
  if (!hasCalendarVotingDate(date)) return false;
  // The published 2026 local election and referendum shared polling hours.
  // Other dates without verified hours expire at the end of their Taipei date.
  const closing = closesAt ?? (date === '2026-11-28' ? '16:00' : null);
  if (closing) return +now < Date.parse(date + 'T' + closing + ':00+08:00');
  return date >= taipeiElectionDate(now);
}

export function daysUntilElection(date: string, now = new Date()) {
  if (!isOpenVotingDate(date, now)) return null;
  return Math.round((Date.parse(date) - Date.parse(taipeiElectionDate(now))) / 86_400_000);
}

export function isDatedVoting(status: string, date: string | null, now = new Date()) {
  return isVotingStatus(status) && isOpenVotingDate(date, now);
}

export function isPollingClosedPendingResults(status: string, date: string | null, now = new Date()) {
  return isVotingStatus(status) && hasCalendarVotingDate(date) && !isOpenVotingDate(date, now);
}
