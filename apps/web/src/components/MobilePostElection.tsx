import { useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { mobileOfficialResults, mobileResultEvent } from '../data/mobileOfficialResults';
import { useI18n } from '../i18n';
import { findMobileOfficialResult, mobileInaugurationStatus, officialElectionSource } from '../lib/mobileOfficialResult';
import { useMyBallot } from '../lib/useMyBallot';
import { officialLocalResultsPath, personPath } from '../routes/routePaths';
import { useVotingRegion, type VotingRegionPreference } from '../votingRegion';

const mobileQuery = '(max-width: 767px)';
function subscribeToMobileViewport(listener: () => void) {
  const viewport = window.matchMedia(mobileQuery);
  viewport.addEventListener('change', listener);
  return () => viewport.removeEventListener('change', listener);
}
const isMobileViewport = () => window.matchMedia(mobileQuery).matches;
const isServerMobileViewport = () => false;

export function MobilePostElection({ preference, today, primary }: { preference: VotingRegionPreference; today: string; primary: boolean }) {
  const english = useI18n().language === 'en';
  const { setEditorOpen } = useVotingRegion();
  const isMobile = useSyncExternalStore(subscribeToMobileViewport, isMobileViewport, isServerMobileViewport);
  const enabled = isMobile && today > mobileResultEvent.votingDate;
  const { result, loading, error, retry } = useMyBallot(mobileResultEvent.key, preference, enabled);
  if (!enabled) return null;
  const title = english ? 'Who was elected in my constituency?' : '我的選區誰當選？';
  const items = result?.items.filter(item => item.office === 'mayor' || item.office === 'councilor') ?? [];
  const titleClass = 'font-display text-lg leading-snug text-white';
  const linkClass = 'inline-flex min-h-11 items-center text-accent underline underline-offset-4';
  return (
    <section data-mobile-official-results className="pixel-corners border border-line/80 bg-panel p-4" aria-labelledby="my-official-results-title">
      <p className="mb-1 text-[11px] text-slate-400">{mobileResultEvent.year} {english ? 'Local elections' : '地方選舉'}</p>
      {primary ? <h1 id="my-official-results-title" className={titleClass}>{title}</h1> : <h2 id="my-official-results-title" className={titleClass}>{title}</h2>}
      {loading ? <p role="status" className="mt-3 text-sm text-slate-400">{english ? 'Loading constituency information…' : '正在載入選區…'}</p> : null}
      {error ? <button type="button" onClick={retry} className={linkClass}>{english ? 'Retry constituency lookup' : '重試選區查詢'}</button> : null}
      <div className="mt-3 grid gap-2">
        {items.map(item => {
          const office = item.office === 'mayor' ? (english ? 'Mayor or magistrate' : '縣市長') : (english ? 'Councilor' : '議員');
          const outcome = item.status === 'confirmed'
            ? findMobileOfficialResult(mobileOfficialResults, item.mappingId, today, mobileResultEvent.votingDate) : null;
          return (
            <section key={item.office} className="border border-line/70 bg-bg/45 p-3 text-sm">
              <h3 className="font-semibold text-fg">{office}{item.constituencyName ? ' · ' + item.constituencyName : ''}</h3>
              {outcome?.recount ? <a href={outcome.recount.url} className="mt-2 inline-block text-amber-200 underline underline-offset-4">{outcome.declaration
                ? (english ? 'Separate recount procedure · court notice' : '另有重新計票程序 · 法院說明')
                : (english ? 'Recount not yet complete · official notice' : '驗票未結 · 官方通知')}</a> : null}
              {outcome?.declaration ? <>
                <a href={outcome.declaration.notice.url} className={linkClass}>
                  {english ? 'Official winners notice' : '正式當選公告'} · {outcome.declaration.notice.issuedOn}
                </a>
                {outcome.correction && outcome.correction.url !== outcome.declaration.notice.url
                  ? <a href={outcome.correction.url} className={linkClass}>{english ? 'CEC corrected results' : '中選會更正結果'} · {outcome.correction.issuedOn}</a> : null}
                <ul className="divide-y divide-line/60">
                  {outcome.declaration.winners.map(winner => {
                    const inauguration = mobileInaugurationStatus(winner.inauguration, today);
                    const hasProfile = winner.personId && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(winner.personId);
                    return <li key={winner.ballotNumber} className="flex flex-wrap items-center gap-x-3 py-1">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold text-white">{winner.ballotNumber} · {winner.name} <span className="text-xs text-signal">{english ? 'Elected' : '當選'}</span></p>
                        {winner.votes !== undefined ? <p className="text-xs text-slate-300">{winner.votes.toLocaleString()} {english ? 'votes' : '票'}</p> : null}
                        {inauguration && winner.inauguration
                          ? <a className="text-xs text-slate-300 underline" href={winner.inauguration.sourceUrl}>{inauguration === 'took-office'
                            ? (english ? 'Took office' : '已就任') : (english ? 'Expected inauguration' : '預定就任')} · {winner.inauguration.date}</a>
                          : <p className="text-xs text-slate-400">{english ? 'Inauguration not verified' : '就任狀態未確認'}</p>}
                      </div>
                      {hasProfile && winner.personId ? <Link to={personPath(winner.personId)} className={linkClass}>{english ? 'Profile' : '人物'}</Link> : null}
                      {winner.platformUrl && officialElectionSource(winner.platformUrl) ? <a href={winner.platformUrl} className={linkClass}>{english ? 'Official platform' : '公報政見'}</a> : null}
                    </li>;
                  })}
                </ul>
              </> : <p className="mt-1 text-slate-400">{item.status === 'needs-setting'
                ? (english ? 'Complete your registration settings to identify your district.' : '請補齊戶籍設定，才能確認選區。')
                : item.status !== 'confirmed'
                  ? (english ? 'Constituency not verified.' : '選區尚未確認。')
                  : (english ? 'A verified winners notice is not available here yet.' : '本站尚未收錄可核驗的正式當選公告。')}</p>}
              {item.status === 'needs-setting' ? <button type="button" onClick={() => setEditorOpen(true)} className={linkClass}>{english ? 'Complete settings' : '補齊戶籍設定'}</button> : null}
              {item.href ? <Link to={item.href} className={linkClass}>{english ? 'District election & platforms' : '查看選區與政見'}</Link> : null}
            </section>
          );
        })}
      </div>
      <Link to={officialLocalResultsPath} className={linkClass}>{english ? 'View 2026 local election results' : '查看 2026 地方選舉結果'}</Link>
    </section>
  );
}
