import type { MobileOfficialResult } from '../data/mobileOfficialResults.ts';

export { taipeiElectionDate } from './electionTiming.ts';

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = new Date(value + 'T00:00:00Z');
  return Number.isFinite(time.valueOf()) && time.toISOString().slice(0, 10) === value;
}

export function officialElectionSource(url: string, kind: 'cec' | 'official' = 'cec') {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    return kind === 'cec'
      ? parsed.hostname.endsWith('.cec.gov.tw') && parsed.hostname !== 'vote.cec.gov.tw'
      : parsed.hostname.endsWith('.gov.tw');
  } catch {
    return false;
  }
}

export function findMobileOfficialResult(rows: readonly MobileOfficialResult[], mappingId: string | undefined, today: string, votingDate: string) {
  if (!mappingId || today <= votingDate) return null;
  const matches = rows.filter(row => row.mappingId === mappingId);
  if (matches.length !== 1) return null;
  const { declaration, declarationAvailableOn, recount, correction } = matches[0];
  const validNotice = (notice: NonNullable<MobileOfficialResult['recount']>, kind: 'cec' | 'official') =>
    officialElectionSource(notice.url, kind) && notice.documentNumber.trim().length > 0
      && isDate(notice.issuedOn) && notice.issuedOn >= votingDate && notice.issuedOn <= today;
  const winners = declaration?.winners ?? [];
  const validWinners = winners.length > 0 && winners.every(winner => winner.name.trim().length > 0
    && Number.isInteger(winner.ballotNumber) && winner.ballotNumber > 0)
    && new Set(winners.map(winner => winner.ballotNumber)).size === winners.length;
  const validCorrection = correction && validNotice(correction, 'cec') ? correction : undefined;
  const declarationAvailable = declarationAvailableOn === undefined || (declaration !== undefined
    && isDate(declarationAvailableOn) && declarationAvailableOn >= declaration.notice.issuedOn && declarationAvailableOn <= today);
  return {
    declaration: declaration && declarationAvailable && validWinners && validNotice(declaration.notice, 'cec')
      ? validCorrection ? declaration : { ...declaration, winners: winners.map(winner => ({ ...winner, votes: undefined })) }
      : undefined,
    correction: validCorrection,
    recount: recount && validNotice(recount, 'official') ? recount : undefined,
  };
}

export function mobileInaugurationStatus(value: NonNullable<NonNullable<MobileOfficialResult['declaration']>['winners'][number]['inauguration']> | undefined, today: string) {
  if (!value || !isDate(value.date) || !officialElectionSource(value.sourceUrl, 'official')) return null;
  if (value.status === 'took-office' && value.date <= today) return 'took-office';
  if (value.status === 'scheduled' && value.date >= today) return 'scheduled';
  return null;
}
