import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SectionPanel } from './SectionPanel';
import { CommitteeEvidencePanel } from './CommitteeEvidencePanel';
import { LegislativeActionEvidencePanel } from './LegislativeActionEvidencePanel';
import { PlenaryFullVideoLinks } from './PlenaryFullVideoLinks';
import { useI18n } from '../i18n';
import { legislativeProfileBase, readLegislativeProfileIds } from '../lib/legislativeProfiles';

type RecordRow = {
  title: string;
  source: string;
  date?: string;
  dates?: string[];
  time?: string;
  meeting?: number;
  status?: string;
  choice?: string;
  decisionAxis?: 'maintain_resolution';
  video?: string;
  reply?: string;
  voteEventId?: string;
};

const categories = ['attendance', 'votes', 'consentVotes', 'oral', 'written'] as const;
type Category = typeof categories[number];
const ratioCategories = ['attendance', 'votes', 'consentVotes'] as const;
type RatioCategory = typeof ratioCategories[number];
type Session = Record<Category, RecordRow[]> & { voteCoverage?: { status: 'reviewed' | 'incomplete' }; eligible?: Record<RatioCategory, number | null>; consentCoverage?: { status: 'reviewed' | 'incomplete'; unit: 'nominee'; throughMeeting?: number; source?: string } };
type LegislativeProfile = {
  term: 11;
  personId: string;
  name: string;
  tenure: { start: string; end: string | null; source?: string };
  sessions: Record<string, Session>;
  preparatory?: RecordRow[];
  attendanceThroughSitting?: number;
};
type ProfileState = { kind: 'ready'; profile: LegislativeProfile } | { kind: 'absent' | 'loading' | 'failed' };

const PAGE_SIZE = 12;
function isRow(value: unknown): value is RecordRow {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<RecordRow>;
  const optionalText = [row.date, row.time, row.status, row.choice, row.video, row.reply, row.voteEventId];
  return typeof row.title === 'string' && typeof row.source === 'string'
    && optionalText.every((item) => item == null || typeof item === 'string')
    && (row.decisionAxis == null || row.decisionAxis === 'maintain_resolution')
    && (row.dates == null || (Array.isArray(row.dates) && row.dates.every((date) => typeof date === 'string')))
    && (row.meeting == null || (typeof row.meeting === 'number' && Number.isInteger(row.meeting)));
}

function isProfile(value: unknown, personId: string): value is LegislativeProfile {
  if (!value || typeof value !== 'object') return false;
  const profile = value as Partial<LegislativeProfile>;
  return profile.term === 11 && profile.personId === personId && typeof profile.name === 'string'
    && !!profile.tenure && typeof profile.tenure.start === 'string'
    && (profile.tenure.end == null || typeof profile.tenure.end === 'string')
    && (profile.tenure.source == null || typeof profile.tenure.source === 'string')
    && (profile.attendanceThroughSitting == null || (Number.isSafeInteger(profile.attendanceThroughSitting) && profile.attendanceThroughSitting > 0))
    && !!profile.sessions && typeof profile.sessions === 'object' && !Array.isArray(profile.sessions)
    && Object.entries(profile.sessions).every(([key, session]) =>
      /^[1-6]$/.test(key) && !!session
      && categories.every((category) => Array.isArray(session[category]) && session[category].every(isRow))
      && (session.eligible == null || ratioCategories.every((key) => {
        const count = session.eligible?.[key];
        return count === null || (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0);
      })))
    && (profile.preparatory == null || (Array.isArray(profile.preparatory) && profile.preparatory.every(isRow)));
}

const zh = {
  heading: '立院工作紀錄', term: '第 11 屆', session: '會期', all: '全部會期',
  scope: '分子是名冊所列出席或表決參與，分母是任內已核對的可參與次數。未列名不等於缺席。',
  leaveCount: '另有請假', noRatio: '無可比次數', uncertainRatio: '分母未核清', leaveReasonMissing: '未收錄請假原因',
  tenure: '本屆任期', present: '仍在任', end: '離職生效', source: '官方來源', video: '影音', reply: '正式答覆',
  loading: '正在載入立院工作紀錄…', failure: '暫時無法載入立院工作紀錄。', retry: '重試',
  empty: '目前沒有可列出的已核對紀錄。', more: '顯示更多', units: '筆',
  group: '會次共用名冊，非逐日簽到', noDate: '僅核到會次',
  attendance: '出席與請假', votes: '一般記名表決', consentVotes: '同意權投票',
  oral: '口頭質詢', written: '書面質詢', preparatory: '預備會議',
  preface: '預備會議另列，不納入一般院會統計。',
  currentScope: (through?: number) => through ? '第 6 會期出席名冊、院會質詢登記已核至第 1–' + through + ' 次院會。' : '第 6 會期資料持續核對中。',
  metricUnits: '出席按會次、記名表決按案次、同意權按提名人次；質詢只計已收錄院會。',
  consentIncomplete: '同意權資料未齊，暫不顯示比率。',
  recordedCount: '已收錄', notComplete: '未完整盤點',
  partialScope: '一般記名表決與書面質詢只顯示已收錄紀錄；未收錄不代表未投票或未質詢。',
};
const en: typeof zh = {
  heading: 'Legislative work', term: '11th Legislative Yuan', session: 'Session', all: 'All sessions',
  scope: 'Listed attendance or voting / verified opportunities in office. Unlisted does not mean absent.',
  leaveCount: 'On leave', noRatio: 'No comparable opportunities', uncertainRatio: 'Denominator unverified', leaveReasonMissing: 'Leave reason not recorded here',
  tenure: 'Term of service', present: 'In office', end: 'Departure effective', source: 'Official source', video: 'Video', reply: 'Official reply',
  loading: 'Loading legislative work…', failure: 'Legislative work could not be loaded.', retry: 'Retry',
  empty: 'No verified records to show.', more: 'Show more', units: 'records',
  group: 'Shared sitting roster, not day-by-day attendance', noDate: 'Verified at the sitting level only',
  attendance: 'Attendance and leave', votes: 'Ordinary roll calls', consentVotes: 'Confirmation votes',
  oral: 'Oral questions', written: 'Written questions', preparatory: 'Preparatory meeting',
  preface: 'Preparatory meeting records are separate from regular plenary counts.',
  currentScope: (through?: number) => through ? 'Session 6 attendance and question registrations verified through plenary sittings 1–' + through + '.' : 'Session 6 source coverage is still under review.',
  metricUnits: 'Attendance counts sittings, roll calls count motions, confirmation votes count nominees, and questions cover recorded plenary sittings only.',
  consentIncomplete: 'Confirmation vote coverage is incomplete. No rate is shown.',
  recordedCount: 'Recorded', notComplete: 'Not fully checked',
  partialScope: 'Ordinary roll calls and written questions show records collected so far. An unlisted record is not evidence that no vote or question took place.',
};

const knownValues: Record<string, [string, string]> = {
  present: ['出席', 'Present'], leave: ['請假', 'On leave'], excused: ['請假', 'On leave'],
  unknown: ['未能判定', 'Not determined'], yes: ['贊成', 'Yes'], no: ['反對', 'No'],
  abstain: ['棄權', 'Abstained'], consent: ['同意', 'Consent'], reject: ['不同意', 'Reject'],
  original_only: ['已核對原文；未核對正式答覆', 'Official text verified; reply unverified'],
  invalid: ['無效票', 'Invalid ballot'], paired: ['已核對原文與正式答覆', 'Question and official reply matched'], registered_only: ['已登記；原文或答覆未確認', 'Registered; text or reply unverified'],
};
function displayValue(value: string | undefined, english: boolean) {
  return value ? knownValues[value]?.[english ? 1 : 0] ?? value : undefined;
}

function officialUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password
      && /(^|\.)ly\.gov\.tw$/i.test(url.hostname)) return url.href;
  } catch { /* An invalid source is not a clickable link. */ }
  return undefined;
}

function OfficialLink({ url, label }: { url?: string; label: string }) {
  const href = officialUrl(url);
  return href ? <a className="text-accent underline underline-offset-2 hover:text-white" href={href}
    target="_blank" rel="noreferrer noopener">{label}</a> : null;
}

type LabeledRow = { session: string | null; row: RecordRow };
type Group = { key: Category | 'preparatory'; rows: LabeledRow[]; metric?: { actual: number; eligible: number | null; leave: number } };

function formatMetric(group: Group, labels: typeof zh) {
  const partial = group.key === 'written' || (group.key === 'votes' && group.metric?.eligible == null);
  if (partial) return group.rows.length ? labels.recordedCount + ' ' + group.rows.length.toLocaleString() + ' ' + labels.units : labels.notComplete;
  if (!group.metric) return group.rows.length.toLocaleString() + ' ' + labels.units;
  const { actual, eligible } = group.metric;
  if (eligible === null || actual > eligible) return actual.toLocaleString() + '（' + labels.uncertainRatio + '）';
  if (eligible === 0) return '—';
  return actual.toLocaleString() + ' / ' + eligible.toLocaleString();
}
function RecordGroup({ group, labels, english }: { group: Group; labels: typeof zh; english: boolean }) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const showSession = group.rows.some((item) => item.session !== group.rows[0]?.session);
  return (
    <details className="border border-line/60 bg-bg/35" data-legislative-category={group.key}
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="flex cursor-pointer items-center justify-between gap-3 p-3 text-sm font-semibold text-white
        focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
        <span>{labels[group.key]}</span>
        <span className="shrink-0 font-normal tabular-nums text-slate-300">
          {formatMetric(group, labels)} <span aria-hidden="true">▾</span>
        </span>
      </summary>
      {open ? (
        <div className="border-t border-line/50">
          {group.key === 'preparatory' ? <p className="px-3 pt-3 text-xs text-slate-300">{labels.preface}</p> : null}
          {group.rows.length === 0 ? <p className="p-3 text-sm text-slate-300">{labels.empty}</p> : (
            <ul className="divide-y divide-line/50">
              {group.rows.slice(0, limit).map(({ session, row }, index) => {
                const dateText = row.date
                  ? [row.date, row.time].filter(Boolean).join(' ')
                  : row.dates?.length ? (group.key === 'votes' ? (english ? 'Date unverified; possible dates: ' : '日期未明；可能日期：') : '') + row.dates.join(' / ') : labels.noDate;
                const tag = row.decisionAxis === 'maintain_resolution' && (row.choice === 'yes' || row.choice === 'no')
                  ? row.choice === 'yes'
                    ? english ? 'Uphold the original decision (oppose reconsideration)' : '維持原決議（反對覆議）'
                    : english ? 'Overturn the original decision (support reconsideration)' : '不維持原決議（贊成覆議）'
                  : displayValue(row.choice ?? row.status, english);
                const meetingText = row.meeting
                  ? english ? 'Sitting ' + row.meeting : '第 ' + row.meeting + ' 次'
                  : null;
                return (
                  <li key={session + ':' + index} className="grid min-w-0 gap-1.5 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-4">
                    <div className="min-w-0 space-y-1.5">
                      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-300">
                        {showSession && session ? <span>{english ? 'Session ' + session : '第 ' + session + ' 會期'}</span> : null}
                        {meetingText ? <span>{meetingText}</span> : null}
                        <span>{dateText}</span>
                        {group.key === 'attendance' && (row.dates?.length ?? 0) > 1 ? <span>{labels.group}</span> : null}
                      </p>
                      <p className="break-words text-sm text-white">{row.title}</p>
                      {group.key === 'attendance' && (row.status === 'leave' || row.status === 'excused') ? <p className="text-xs text-slate-300">{labels.leaveReasonMissing}</p> : null}
                      {tag ? <span className="inline-block rounded border border-line/70 px-1.5 py-0.5 text-xs text-slate-200">{tag}</span> : null}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs sm:justify-end">
                      <OfficialLink url={row.source} label={labels.source} />
                      <OfficialLink url={row.video} label={labels.video} />
                      {row.voteEventId?<Link className="text-accent underline underline-offset-2" to={'/legislative-work/votes?vote='+encodeURIComponent(row.voteEventId)}>{english?'Full roll call':'完整表決'} →</Link>:null}
                      {group.key==='attendance'?<PlenaryFullVideoLinks session={session} meeting={row.meeting} dates={row.dates??(row.date?[row.date]:[])} english={english}/>:null}
                      <OfficialLink url={row.reply} label={labels.reply} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {group.rows.length > limit ? (
            <button type="button" className="m-3 border border-line px-3 py-2 text-sm text-accent hover:border-accent focus-visible:outline focus-visible:outline-accent"
              onClick={() => setLimit((previous) => previous + PAGE_SIZE)}>
              {labels.more} ({group.rows.length - limit} {labels.units})
            </button>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}

function ProfileRecords({ profile, english, labels }: { profile: LegislativeProfile; english: boolean; labels: typeof zh }) {
  const sessions = Object.keys(profile.sessions).sort((a, b) => Number(b) - Number(a));
  const [selected, setSelected] = useState(sessions[0] ?? 'all');
  const selectedSessions = selected === 'all' ? sessions : [selected];
  const groups: Group[] = categories.map((key) => ({
    key,
    rows: selectedSessions.flatMap((session) => (profile.sessions[session]?.[key] ?? []).map((row) => ({ session, row }))),
  }));
  for (const group of groups) {
    if (!ratioCategories.some((key) => key === group.key)) continue;
    const key = group.key as RatioCategory;
    const counts = selectedSessions.map((n) => {
      const session = profile.sessions[n];
      // Legacy shards never established an independent complete case inventory.
      if (key === 'votes' && session?.voteCoverage?.status !== 'reviewed') return null;
      if (key === 'consentVotes' && (session?.consentCoverage?.status === 'incomplete' || (!session?.consentCoverage && (n === '2' || n === '3')))) return null;
      return session?.eligible?.[key];
    });
    const eligible = counts.some((v) => v == null) ? null : counts.reduce<number>((sum, n) => sum + (n ?? 0), 0);
    const leave = key === 'attendance' ? group.rows.filter(({ row }) => row.status === 'leave' || row.status === 'excused').length : 0;
    const actual = key === 'attendance' ? group.rows.filter(({ row }) => row.status === 'present').length : group.rows.length;
    group.metric = { actual, eligible, leave };
  }
  if (profile.preparatory?.length && (selected === 'all' || sessions.length === 0)) {
    groups.push({ key: 'preparatory', rows: profile.preparatory.map((row) => ({ session: null, row })) });
  }
  const stats = groups.filter((group) => group.key !== 'preparatory');
  return (
    <SectionPanel title={labels.heading} eyebrow={labels.term}>
      <div className="space-y-3" data-legislative-profile>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 text-xs leading-relaxed text-slate-300">
            <p>
              {labels.tenure}：{profile.tenure.start} · {profile.tenure.end ? labels.end + ' ' + profile.tenure.end : labels.present}
              {' ' }<OfficialLink url={profile.tenure.source} label={labels.source} />
            </p>
            {selectedSessions.includes('6') ? <p data-legislative-session-scope>{labels.currentScope(profile.attendanceThroughSitting)}</p> : null}
            <details>
              <summary className="cursor-pointer text-accent">{english ? 'How these counts are calculated' : '統計怎麼算？'}</summary>
              <p className="mt-1">{labels.scope} {labels.metricUnits}</p>
            </details>
          </div>
          {sessions.length ? (
            <label className="flex items-center gap-2 text-sm text-slate-200">
              <span>{labels.session}</span>
              <select className="border border-line bg-bg px-2 py-1.5 text-white focus-visible:outline focus-visible:outline-accent"
                value={selected} onChange={(event) => setSelected(event.currentTarget.value)}>
                {sessions.map((session) => <option key={session} value={session}>{english ? 'Session ' + session : '第 ' + session + ' 會期'}</option>)}
                <option value="all">{labels.all}</option>
              </select>
            </label>
          ) : null}
        </div>
        {sessions.length ? (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded border border-line/60 bg-bg/35 p-3 sm:grid-cols-5">
            {stats.map((group) => (
              <div key={group.key} className="min-w-0">
                <dt className="text-xs leading-normal text-slate-300">{labels[group.key]}</dt>
                <dd className="mt-0.5 text-sm font-semibold tabular-nums text-white" data-legislative-metric={group.key}>
                  {formatMetric(group, labels)}
                </dd>
                {group.metric?.leave ? <dd className="text-xs text-slate-300">{labels.leaveCount} {group.metric.leave} {labels.units}</dd> : null}
                {group.metric?.eligible === 0 ? <dd className="text-xs text-slate-300">{labels.noRatio}</dd> : null}
              </div>
            ))}
          </dl>
        ) : null}
        {sessions.length ? <p className="text-xs text-slate-300">{labels.partialScope}</p> : null}
        {stats.some(group => group.key === 'consentVotes' && group.metric?.eligible === null) ? <p className="text-xs text-slate-300">{labels.consentIncomplete}</p> : null}
        <div className="grid gap-2">
          {groups.filter((group) => sessions.length || group.key === 'preparatory')
            .map((group) => <RecordGroup key={selected + ':' + group.key} group={group} labels={labels} english={english} />)}
        </div>
        <CommitteeEvidencePanel key={profile.personId} personId={profile.personId} english={english} />
        <LegislativeActionEvidencePanel key={'actions:'+profile.personId} personId={profile.personId} english={english} />
      </div>
    </SectionPanel>
  );
}

export function LegislativeWorkPanel({ personId }: { personId: string }) {
  const { language } = useI18n();
  const english = language === 'en';
  const labels = english ? en : zh;
  const marker = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ProfileState>({ kind: 'absent' });
  const [near, setNear] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = marker.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNear(true);
        observer.disconnect();
      }
    }, { rootMargin: '160px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let active = true;
    const controller = new AbortController();
    async function load() {
      setState({ kind: 'loading' });
      try {
        const ids = await readLegislativeProfileIds();
        if (!active) return;
        if (!ids.has(personId)) {
          setState({ kind: 'absent' });
          return;
        }
        const response = await fetch(legislativeProfileBase + encodeURIComponent(personId) + '.json', { signal: controller.signal });
        if (!response.ok) throw new Error('Legislative profile unavailable');
        const value: unknown = await response.json();
        if (!isProfile(value, personId)) throw new Error('Invalid legislative profile');
        if (active) setState({ kind: 'ready', profile: value });
      } catch {
        if (active) setState({ kind: 'failed' });
      }
    }
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [near, personId, attempt]);

  if (state.kind === 'absent') {
    // Keep the marker out of the parent layout when the profile is not covered.
    return <div className="relative h-0 !m-0" aria-hidden="true"><div className="absolute h-px w-px" ref={marker} /></div>;
  }

  if (state.kind === 'ready') return <ProfileRecords key={personId} profile={state.profile} english={english} labels={labels} />;
  return (
    <SectionPanel title={labels.heading} eyebrow={labels.term}>
      <p role="status" className="text-sm text-slate-300">{state.kind === 'loading' ? labels.loading : labels.failure}</p>
      {state.kind === 'failed' ? (
        <button type="button" className="mt-3 border border-line px-3 py-2 text-sm text-accent hover:border-accent"
          onClick={() => setAttempt((previous) => previous + 1)}>{labels.retry}</button>
      ) : null}
    </SectionPanel>
  );
}
