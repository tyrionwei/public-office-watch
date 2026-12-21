import { useMemo, useState } from 'react';
import { pilotPledge } from '../data/legislativePledgePilot';
import { buildLegislativeTimeline } from '../lib/legislativeTimeline';
import type { TimelineKind } from '../lib/legislativeTimeline';
import type { LegislativeProfile } from './LegislativeWorkPanel';

const types: Record<TimelineKind, string> = {
  attendance: '出席與請假', votes: '一般記名表決', consentVotes: '同意權投票', oral: '口頭質詢',
  written: '書面質詢', preparatory: '預備會議', proposal: '提案與連署', context: '議案背景',
};
const pageSize = 20;
function Source({ href, children }: { href?: string; children: string }) {
  if (!href) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.username || url.password || url.port
      || !/(^|\.)(ly\.gov\.tw|cec\.gov\.tw|moj\.gov\.tw)$/.test(url.hostname)) return null;
  } catch { return null; }
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">{children}</a>;
}
export function LegislativePledgeTimeline({ profile, describe }: {
  profile: LegislativeProfile;
  describe: (value: string | undefined) => string | undefined;
}) {
  const rows = useMemo(() => buildLegislativeTimeline(profile), [profile]);
  const [kind, setKind] = useState<TimelineKind | 'all'>('all');
  const [pledgeOnly, setPledgeOnly] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const visible = rows.filter(row => (kind === 'all' || row.kind === kind) && (!pledgeOnly || row.evidence));
  return (
    <section aria-labelledby="ly-timeline-heading" className="space-y-3 border-y border-line py-4" data-legislative-timeline>
      <div>
        <h3 id="ly-timeline-heading" className="font-semibold text-white">任內工作時間軸</h3>
        <p className="mt-1 text-xs leading-relaxed text-slate-300">列出本站已核的院會出席、質詢與表決，以及已補入的提案與議案進度。提案與委員會紀錄尚未完整收錄；無政見標記不代表無關，未收錄也不代表沒做。</p>
      </div>
      <details className="rounded border border-line bg-bg/35 p-3">
        <summary className="cursor-pointer text-sm font-semibold text-white">{pilotPledge.label}：{pilotPledge.title} · {pilotPledge.statusLabel}</summary>
        <p className="my-2 text-sm text-slate-200">{pilotPledge.conclusion}</p>
        <p className="text-xs text-slate-300">核對至 {pilotPledge.verifiedOn}。號次由本站編列，這裡先核一條，不是完整政見清單。</p>
        <div className="mt-2 flex flex-wrap gap-3 text-xs">
          <Source href={pilotPledge.source}>競選公報原文</Source>
          <Source href={pilotPledge.law}>現行法條</Source>
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex flex-wrap items-center gap-2 text-slate-200">紀錄類型
          <select className="rounded border border-line bg-bg px-2 py-1.5 text-white" value={kind}
            onChange={event => { setKind(event.currentTarget.value as TimelineKind | 'all'); setLimit(pageSize); }}>
            <option value="all">全部事項</option>
            {Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="flex min-h-10 items-center gap-2 text-slate-200">
          <input type="checkbox" checked={pledgeOnly} onChange={event => { setPledgeOnly(event.currentTarget.checked); setLimit(pageSize); }} />
          只看 {pilotPledge.label}
        </label>
      </div>
      <p role="status" className="text-xs text-slate-300">符合 {visible.length} 筆</p>
      <ol className="space-y-2">
        {visible.slice(0, limit).map(row => (
          <li className="min-w-0" key={row.id}>
            <details className="rounded border border-line/70 bg-bg/35 p-3">
              <summary className="cursor-pointer text-sm text-white">
                <span className="text-xs text-slate-300">{row.dates.join('、') || '日期未核'}{row.session ? ' · 第 ' + row.session + ' 會期' : ''}{row.meeting ? ' · 第 ' + row.meeting + ' 次' : ''} · {types[row.kind]}</span>
                <span className="mt-1 block break-words font-semibold">{row.evidence?.title ?? row.title}</span>
                {row.evidence ? <span className="mt-1 inline-block rounded border border-line px-2 text-xs leading-6 text-accent">{pilotPledge.label} · {row.evidence.relevance}</span> : null}
              </summary>
              <div className="mt-3 space-y-2 break-words text-sm leading-relaxed text-slate-200">
                {row.dates.length > 1 && row.kind === 'attendance' ? <p>會次共用名冊，非逐日簽到。</p> : null}
                {row.status ? <p>{describe(row.status)}</p> : null}
                {row.choice ? <p>{row.decisionAxis === 'maintain_resolution' && row.choice === 'yes'
                  ? '維持原決議（反對覆議）' : row.decisionAxis === 'maintain_resolution' && row.choice === 'no'
                    ? '不維持原決議（贊成覆議）' : describe(row.choice)}</p> : null}
                {row.evidence ? <>
                  <p><strong>為什麼對應：</strong>{row.evidence.rationale}</p>
                  <p><strong>角色：</strong>{row.evidence.role}</p>
                  <p><strong>{row.kind === 'oral' ? '官方逐字稿摘要：' : '官方紀錄摘要：'}</strong>{row.evidence.facts}</p>
                  <p><strong>當時結果：</strong>{row.evidence.outcome}</p>
                  <p className="rounded bg-black/20 p-2"><strong>POW 判讀：</strong>{row.evidence.analysis}</p>
                </> : null}
                <div className="flex flex-wrap gap-3 text-xs">
                  <Source href={row.evidence?.source ?? row.source}>{row.evidence?.kind === 'oral' ? '官方逐字稿' : '官方來源'}</Source>
                  <Source href={row.evidence?.material}>官方原文附件</Source>
                  <Source href={row.evidence?.video ?? row.video}>官方影音</Source>
                  <Source href={row.reply}>正式答覆</Source>
                </div>
              </div>
            </details>
          </li>
        ))}
      </ol>
      {visible.length === 0 ? <p className="text-sm text-slate-300">已收錄的紀錄沒有符合這組篩選條件。</p> : null}
      {limit < visible.length ? <button className="rounded border border-line px-3 py-2 text-sm text-accent" type="button"
        onClick={() => setLimit(previous => previous + pageSize)}>顯示更多</button> : null}
    </section>
  );
}
