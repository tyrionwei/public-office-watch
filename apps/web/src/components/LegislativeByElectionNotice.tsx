import { findLegislativeByElection2027 } from '../data/legislativeByElection2027';
import { useI18n } from '../i18n';

export function LegislativeByElectionNotice({ regionId, regionLabel, now }: {
  regionId: string | null | undefined;
  regionLabel: string;
  now: Date;
}) {
  const { language } = useI18n();
  const election = findLegislativeByElection2027(regionId, now);
  if (!election) return null;
  const en = language === 'en';
  const title = en ? 'Legislative by-election' : '區域立委補選';
  const district = election.district === null ? '' : (en ? ` · District ${election.district}` : `第 ${election.district} 選舉區`);
  const schedule = [
    [en ? 'Election announcement' : '發布選舉公告', election.announcementDate],
    [en ? 'Candidate registration' : '受理候選人登記', `${election.registrationStarts} ～ ${election.registrationEnds}`],
    [en ? 'Official candidate list' : '公告候選人名單', election.candidateListDate],
  ];
  return <section aria-label={title} className="pixel-corners space-y-3 border border-line/80 bg-panel p-4">
    <p className="text-xs text-slate-400">{en ? 'Upcoming regional elections' : '區域即將選舉'}</p>
    <h2 className="font-display text-lg text-white">{regionLabel}{district} · {title}</h2>
    <p className="text-sm text-accent"><time dateTime={election.votingDate}>{election.votingDate}</time>{' '}
      {election.opensAt}–{election.closesAt} {en ? '(Taipei time)' : '（台灣時間）'}</p>
    <p className="text-sm text-slate-300">{en
      ? 'This is a regional notice, not a confirmation of your voting eligibility. Check the official constituency and voter roll.'
      : '這是區域選務通知，不代表全縣市或你本人都能投票；請以官方選區及選舉人名冊為準。'}</p>
    <dl className="grid gap-2 text-sm sm:grid-cols-3">{schedule.map(([label, date]) => <div key={label}>
      <dt className="text-slate-400">{label}</dt><dd className="text-fg">{date}</dd>
    </div>)}</dl>
    <a className="inline-flex min-h-11 items-center text-accent underline" href={election.sourceUrl}>
      {en ? 'Central Election Commission schedule' : '查看中選會選務時程'}
    </a>
  </section>;
}
