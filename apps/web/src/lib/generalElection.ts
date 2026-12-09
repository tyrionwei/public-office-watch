import { hasCalendarVotingDate, isVotingStatus } from './electionTiming.ts';
import type { PublicElection } from '../types/publicViews';

export const generalElectionPreviewYear = 2028;

export type GeneralElectionAnnouncement = Pick<PublicElection, 'election_id' | 'name' | 'election_type' | 'status' | 'voting_date'>;

export function hasAnnouncedGeneralElectionDate(election: GeneralElectionAnnouncement | null | undefined):
  election is GeneralElectionAnnouncement & { voting_date: string } {
  return Boolean(election && ['presidential', 'president'].includes(election.election_type)
    && (isVotingStatus(election.status) || election.status === 'completed')
    && hasCalendarVotingDate(election.voting_date));
}
