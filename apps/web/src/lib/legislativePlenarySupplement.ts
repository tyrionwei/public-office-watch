import supplement from '../data/legislativePlenary09to10.json' with { type: 'json' };
import type { LegislativeProfile } from '../components/LegislativeWorkPanel';

type Attendance = [meeting: number, status: 'present' | 'leave'];
type Question = [meeting: number, date: string, page: number, detail: string];
type PersonDelta = { attendance: Attendance[]; oral: Question[]; written: Question[] };
const people = supplement.people as unknown as Record<string, PersonDelta | undefined>;
const meetings = new Map(supplement.meetings.map(row => [row.meeting, row]));
const sourceAt = (meeting: number, page: number) => meetings.get(meeting)!.source + '#page=' + page;
const canServe = ({ start,end }: LegislativeProfile['tenure'], date: string) => start <= date && (!end || date < end);

export function applyLegislativePlenarySupplement(profile: LegislativeProfile): LegislativeProfile {
  const delta = people[profile.personId];
  const session = profile.sessions['6'];
  // Never combine a newer snapshot or change an unverified denominator. The
  // checked baseline is the same attendance window used by the generator.
  if (!delta || !session || session.eligible?.attendance !== 8
    || [session.attendance, session.oral, session.written].some(rows => rows.some(row => (row.meeting ?? 0) >= 9))
    || delta.attendance.some(([number]) => !meetings.get(number)?.dates.every(d => canServe(profile.tenure,d)))) return profile;
  const attendance = delta.attendance.map(([meeting,status]) => ({
    meeting, status, title:'院會出席名冊', dates:meetings.get(meeting)!.dates, source:sourceAt(meeting,1),
  }));
  const oral = delta.oral.map(([meeting,date,page,video]) => ({
    meeting, date, title:'施政｜口頭質詢', source:sourceAt(meeting,page), video,
  }));
  const written = delta.written.map(([meeting,date,page,group]) => ({
    meeting, date, title:group ? '書面質詢登記｜'+group : '書面質詢登記',
    source:sourceAt(meeting,page), status:'registered_only',
  }));
  return {
    ...profile, attendanceThroughSitting:10,
    sessions: { ...profile.sessions, '6': {
      ...session,
      attendance:[...attendance.slice().reverse(), ...session.attendance],
      oral:[...oral.slice().reverse(), ...session.oral],
      written:[...written.slice().reverse(), ...session.written],
      eligible:{ ...session.eligible, attendance:session.eligible.attendance + attendance.length },
    } },
  };
}
