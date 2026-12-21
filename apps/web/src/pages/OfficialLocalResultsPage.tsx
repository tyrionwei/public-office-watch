import { useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell';
import { useI18n } from '../i18n';
import winners from '../data/mobileOfficialResults20261204.json';
import { hualienWinner, recountDeterminationNotice, recountVotes } from '../data/officialRecountNotices';
import index from '../release-data/gazette-index-20261206.json';
import { loadOfficialResultGazette } from '../lib/officialResultGazettes';
import type { ReleaseGazette as Gazette } from '../types/releaseGazette';
import { splitReviewedGazette } from '../lib/splitReviewedGazette';
const available = index.available as Record<string, number[]>;
const districts = index.labels as Record<string, string>;
type WinnerRow = readonly [number, string, string, number | null, number | null];
const winnerSources: [string, readonly WinnerRow[]][] = [
  ...Object.entries(winners as unknown as Record<string, WinnerRow[]>),
  ['2026-10015-mayor', [[...hualienWinner, null, null]]],
];
const rows = winnerSources.flatMap(([id, entries]) => entries.map(([ballot, name, url, page, votes]) => ({
  id, ballot: Number(ballot), name: String(name), url: String(url), page: page === null ? null : Number(page), votes: recountVotes[id]?.find(r => r[0] === Number(ballot) && r[1] === name && r[3])?.[2] ?? Number(votes), district: districts[id] ?? id,
})));
const pageSize = 20;
const keyText = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, '');

function GazetteText({ row, en }: { row: Exclude<Gazette, { kind: 'source' }>; en: boolean }) {
  if (row.kind === 'summary') return <><p>{en ? 'Reviewed summary, not a transcription.' : '核對摘要，非逐字稿。'}</p>
    <ul className="list-disc space-y-2 pl-5">{row.items.map(([label, value]) => <li key={label}><strong>{label}</strong>：{value}</li>)}</ul></>;
  if (row.kind === 'text') return <p className="whitespace-pre-wrap break-words">{row.body}</p>;
  const parts = splitReviewedGazette(row.body, row.spans);
  if (!parts) return <p lang="zh-Hant" className="whitespace-pre-wrap break-words">{row.body}</p>;
  return <div lang="zh-Hant" className="space-y-3">{parts.map(part => {
    if (part.kind === 'section') {
      return <p className="whitespace-pre-wrap break-words border-l border-line pl-3" key={part.start}>{part.text}</p>;
    }
    if (!part.text.trim()) return null;
    const label = part.kind === 'preface' ? (en ? 'Preface' : '\u524d\u8a00') : (en ? 'Note' : '\u9644\u8a18');
    return <aside className="space-y-1 text-sm text-slate-400" key={part.start}>
      <span lang={en ? 'en' : 'zh-Hant'} className="font-semibold">{label}</span>
      <p className="whitespace-pre-wrap break-words">{part.text}</p>
    </aside>;
  })}</div>;
}

function GazetteDisclosure({ race, ballot, en }: { race: string; ballot: number; en: boolean }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [value, setValue] = useState<Exclude<Gazette, { kind: 'source' }> | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || value) return;
    let active = true;
    setFailed(false);
    void loadOfficialResultGazette(race, ballot)
      .then(result => { if (active) setValue(result); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [open, race, ballot, attempt, value]);
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer py-2 text-accent">{en ? 'Read the gazette' : '展開公報政見'}</summary>
    {value ? <GazetteText row={value} en={en} /> : failed ? (
      <button type="button" className="min-h-11 text-accent underline" onClick={() => setAttempt(n => n + 1)}>
        {en ? 'Gazette failed to load. Retry' : '公報文字載入失敗，重試'}
      </button>
    ) : open ? <p role="status">{en ? 'Loading gazette text…' : '正在載入公報文字…'}</p> : null}
  </details>;
}

export function OfficialLocalResultsPage() {
  const { language } = useI18n();
  const en = language === 'en';
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const filtered = rows.filter(row => keyText(row.name + row.district).includes(keyText(query)));
  const button = 'min-h-11 rounded border border-line px-3 py-2 disabled:opacity-40';
  return <AppShell><section className="mx-auto w-full max-w-4xl space-y-4 p-3 text-fg md:p-6">
    <h1 className="font-display text-2xl font-bold text-white">{en ? '2026 official results and gazettes' : '2026 正式當選與公報政見'}</h1>
    <p>{en ? '941 announced winners in 243 mayor, magistrate and council races, including the December 18 corrected results.' : '收錄 243 場縣市長及議員選舉的 941 位正式當選人，包含 12/18 重行審定結果。'}</p>
    <p className="flex flex-wrap gap-3"><a className="text-accent underline" href="https://web.cec.gov.tw/central/article/66572">{en ? 'December 4 CEC proclamation' : '12/4 中選會正式公告'}</a>
      <a className="text-accent underline" href={recountDeterminationNotice.url}>{en ? 'December 18 CEC corrected results' : '12/18 中選會重行審定'}</a></p>
    <p className="text-sm text-slate-400">{en ? 'Gazette text does not replace prior sources or create new pledge voting.' : '公報內容不替換既有政黨政見，也不新增履約投票。'}</p>
    <label className="grid gap-1">{en ? 'Search name or constituency' : '查姓名或選區'}<input value={query} maxLength={100} onChange={event => { setQuery(event.target.value); setPage(0); }} className="min-h-11 w-full rounded border border-line bg-panel p-2" /></label>
    <p role="status">{en ? 'Matches' : '符合筆數'}：{filtered.length}</p>
    <ul className="space-y-2">{filtered.slice(page * pageSize, (page + 1) * pageSize).map(row => {
      const hasGazette = available[row.id]?.includes(row.ballot);
      return <li key={row.id + ':' + row.ballot} className="min-w-0 rounded border border-line bg-panel p-3">
        <h2 className="text-base font-semibold text-white">{row.name}</h2>
        <p className="mt-0.5 text-sm text-slate-300">{row.district} <span aria-hidden="true">·</span> {en ? 'No. ' + row.ballot : row.ballot + ' 號'} <span aria-hidden="true">·</span> {row.votes.toLocaleString(language)} {en ? 'votes' : '票'}</p>
        {recountVotes[row.id] ? <a className="text-sm text-accent underline" href={recountDeterminationNotice.url}>
          {en ? 'December 18 corrected result' : '12/18 重行審定結果'}
        </a> : null}
        {hasGazette ? <GazetteDisclosure race={row.id} ballot={row.ballot} en={en} /> : <a className="inline-flex min-h-11 items-center text-accent underline" href={row.url}>{en ? 'Open the official gazette' : '看官方公報原頁'}</a>}
        <details>
          <summary className="cursor-pointer text-sm text-slate-300 hover:text-white">{en ? 'Official sources' : '官方來源'}</summary>
          <p className="flex flex-wrap gap-3 py-2">{row.page !== null ? <a className="text-accent underline" href={'https://web.cec.gov.tw/api/file/75e342d7-567e-48b9-bf11-bf9bf690df09.pdf#page=' + row.page}>{en ? 'Original proclamation page' : '原當選公告頁碼'} {row.page}</a> : null}
            <a className="text-accent underline" href={row.url}>{en ? 'Official gazette' : '官方公報原頁'}</a></p>
        </details>
      </li>;
    })}</ul>
    <div className="flex gap-3"><button type="button" className={button} disabled={page === 0} onClick={() => setPage(page - 1)}>{en ? 'Previous' : '上一頁'}</button>
      <button type="button" className={button} disabled={(page + 1) * pageSize >= filtered.length} onClick={() => setPage(page + 1)}>{en ? 'Next' : '下一頁'}</button></div>
  </section></AppShell>;
}
