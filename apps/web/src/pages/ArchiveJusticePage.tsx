import { JudicialSummaryPage } from './JudicialSummaryPage';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArchiveDirectory, ArchivePerson } from '../components/ArchiveDirectory';
import { useI18n } from '../i18n';
import { publicDataProvider } from '../lib/publicData';
import type { PublicSearchResult, PublicJudicialPersonDirectoryRow, PublicJudicialPersonRecordRef } from '../lib/publicDataProvider';
import type { PublicPersonProfile } from '../types/publicViews';
import { sensitivePublicClaims } from '../lib/sensitivePublicClaims';
import { legalRecordPresentation, legalCaseClassification } from '../lib/legalRecordPresentation';
import { LegalRecordSummary } from '../components/LegalRecordSummary';
import { JudicialEvidenceLinks } from '../components/JudicialEvidenceLinks';

const courtUrl = (url: string | null) => {
  if (typeof url !== 'string' || !/^https:\/\/(?:[a-z0-9-]+\.)*judicial\.gov\.tw(?:[/?#]|$)/i.test(url)) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.username && !u.password && !u.port
      && (u.hostname === 'judicial.gov.tw' || u.hostname.endsWith('.judicial.gov.tw'));
  } catch { return false; }
};
type DirectoryState = { key: string; status: 'loading' | 'ready' | 'error'; rows: PublicJudicialPersonDirectoryRow[] };
type ProfileState = { status: 'idle' | 'loading' | 'ready' | 'missing' | 'error'; person: PublicPersonProfile | null; refs?: PublicJudicialPersonRecordRef[] | null };
const personIdFromResult = (result: PublicSearchResult) => {
  const match = /^\/people\/([^/?#]+)$/.exec(result.href ?? '');
  if (!match) return null;
  try { const id = decodeURIComponent(match[1]); return /^[A-Za-z0-9-]+$/.test(id) ? id : null; } catch { return null; }
};
const emptyProfile: ProfileState = { status: 'idle', person: null };
const pageSize = 24;
type DirectorySelection = { query: string; page: number; personId: string; recordCount: number; matchedCount: number; present: boolean };
type DirectoryInvalidation = { query: string; page: number; personId: string; recordCount: number; matchedCount: number | null };
function verifiedPersonClaims(person: PublicPersonProfile | null, sourceRefs: PublicJudicialPersonRecordRef[] | null | undefined) {
  const refs = sourceRefs === null ? null : new Map((sourceRefs ?? []).map(ref => [ref.claim_id, ref]));
  return person ? sensitivePublicClaims(person.public_claims.filter(claim => {
    const ref = refs?.get(claim.claim_id);
    return claim.claim_type === 'legal_case' && claim.person_id === person.person.person_id
      && courtUrl(claim.source_url) && claim.review_score >= 70 && (claim.confidence_level === 'A' || claim.confidence_level === 'B')
      && (refs === null || (ref?.person_id === claim.person_id && ref?.source_url === claim.source_url));
  })) : [];
}
function matchedVisibleCount(person: PublicPersonProfile | null, claims: ReturnType<typeof verifiedPersonClaims>, query: string) {
  const needle = query.toLowerCase();
  if (!needle || person?.person.name.toLowerCase().includes(needle)) return claims.length;
  return claims.filter(claim => typeof claim.claim_json.caseNumber === 'string'
    && claim.claim_json.caseNumber.slice(0,120).toLowerCase().includes(needle)).length;
}

export function ArchiveJusticePage() {
  return typeof publicDataProvider.loadJudicialPeopleSummary === 'function' ? <JudicialSummaryPage fallback={<LegacyArchiveJusticePage />} /> : <LegacyArchiveJusticePage />;
}

function LegacyArchiveJusticePage() {
  const { language, t } = useI18n();
  const en = language === 'en';
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<ProfileState>(emptyProfile);
  const [profileRetry, setProfileRetry] = useState(0);
  const [results, setResults] = useState<PublicSearchResult[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [searchRetry, setSearchRetry] = useState(0);
  const [directoryPage, setDirectoryPage] = useState(1);
  const [directoryRetry, setDirectoryRetry] = useState(0);
  const [directory, setDirectory] = useState<DirectoryState>({ key: '', status: 'loading', rows: [] });
  const profileRef = useRef<HTMLElement>(null);
  const selectedFromDirectory = useRef<DirectorySelection | null>(null);
  const invalidatedDirectory = useRef<DirectoryInvalidation | null>(null);
  const hasDirectory = typeof publicDataProvider.loadJudicialPeopleDirectory === 'function';
  const query = q.trim();
  const effectiveQuery = useRef(query);
  effectiveQuery.current = query;
  const directoryKey = JSON.stringify([query, directoryPage, directoryRetry]);
  const shown: DirectoryState = directory.key === directoryKey
    ? directory : { key: directoryKey, status: 'loading', rows: [] };
  // A general person search is a separate fallback only. It must never be
  // presented as evidence that a person has a judicial record.
  const usePersonFallback = !hasDirectory || shown.status === 'error';

  const select = (personId: string, row?: PublicJudicialPersonDirectoryRow) => {
    const stale = invalidatedDirectory.current;
    selectedFromDirectory.current = row
      ? { query, page: directoryPage, personId, recordCount: row.record_count, matchedCount: row.matched_count, present: true }
      : stale && stale.query === query && stale.page === directoryPage && stale.personId === personId
        ? { query, page: directoryPage, personId, recordCount: stale.recordCount, matchedCount: stale.matchedCount ?? 0, present: stale.recordCount > 0 }
        : null;
    setSelected(personId);
    setProfile({ status: 'loading', person: null });
    setProfileRetry(v => v + 1);
  };
  useEffect(() => {
    let active = true;
    if (!hasDirectory) return;
    setDirectory({ key: directoryKey, status: 'loading', rows: [] });
    const timer = setTimeout(() => {
      void Promise.resolve().then(() => publicDataProvider.loadJudicialPeopleDirectory!(query, directoryPage, pageSize))
        .then(rows => {
          if (!active) return;
          const stale = invalidatedDirectory.current;
          if (stale && stale.query === query && stale.page === directoryPage) {
            const row = rows.find(result => result.person_id === stale.personId);
            // A just-withdrawn or source-substituted record must not continue
            // to create an outdated person association or hit count.
            if (row && (row.record_count !== stale.recordCount || (stale.matchedCount !== null && row.matched_count > stale.matchedCount))) {
              setDirectory({ key: directoryKey, status: 'error', rows: [] });
              return;
            }
            invalidatedDirectory.current = null;
          }
          const chosen = selectedFromDirectory.current;
          if (chosen && chosen.query === query && chosen.page === directoryPage) {
            const refreshed = rows.find(result => result.person_id === chosen.personId);
            // Retry comparisons must use the newest accepted directory row,
            // even when the person has disappeared from this query/page.
            selectedFromDirectory.current = {
              ...chosen, recordCount: refreshed?.record_count ?? 0,
              matchedCount: refreshed?.matched_count ?? 0, present: Boolean(refreshed),
            };
          }
          setDirectory({ key: directoryKey, status: 'ready', rows });
        })
        .catch(() => { if (active) setDirectory({ key: directoryKey, status: 'error', rows: [] }); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [query, directoryKey, directoryPage, hasDirectory]);

  useEffect(() => {
    const next = params.get('q') ?? '';
    if (next.trim() !== effectiveQuery.current) {
      selectedFromDirectory.current = null; invalidatedDirectory.current = null;
      setDirectoryPage(1); setSelected(null); setProfile(emptyProfile);
    }
    setQ(next);
  }, [params]);
  useEffect(() => { setSelected(null); setProfile(emptyProfile); }, [query]);
  useEffect(() => {
    let active = true;
    setResults([]); setSearchError(false);
    if (!usePersonFallback || query.length < 2) { setSearchLoading(false); return; }
    setSearchLoading(true);
    const timer = setTimeout(() => {
      void Promise.resolve().then(() => publicDataProvider.searchPublicRecords(query))
        .then(rows => { if (active) setResults(rows.filter(row => row.type === 'person' && personIdFromResult(row) !== null)); })
        .catch(() => { if (active) setSearchError(true); })
        .finally(() => { if (active) setSearchLoading(false); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [query, usePersonFallback, searchRetry]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    setProfile({ status: 'loading', person: null });
    // Published details must intersect exact currently eligible references and
    // the public profile; a withdrawn or substituted source must not reappear.
    const loadRefs = () => {
      if (!hasDirectory) return Promise.resolve<PublicJudicialPersonRecordRef[] | null>(null);
      if (!publicDataProvider.loadJudicialPersonRecords) throw Error('Judicial person records unavailable');
      return publicDataProvider.loadJudicialPersonRecords(selected);
    };
    const reconcile = (refs: PublicJudicialPersonRecordRef[] | null, person?: PublicPersonProfile | null) => {
      if (!active || refs === null) return;
      const currentChosen = selectedFromDirectory.current;
      const chosen = currentChosen?.personId === selected ? currentChosen : null;
      const currentStale = invalidatedDirectory.current;
      const stale = currentStale?.personId === selected ? currentStale : null;
      const scope = chosen ?? stale;
      if (!scope) return;
      // The public reference RPC is authoritative even if the profile read
      // fails. Only a successful profile provides exact matched-case evidence.
      const current = person ? verifiedPersonClaims(person, refs) : null;
      const recordCount = current ? current.length : refs.length;
      const matchedCount = current ? matchedVisibleCount(person ?? null, current, scope.query) : null;
      const expectedAbsence = chosen && !chosen.present && scope.query !== '' && matchedCount === 0;
      const differs = chosen && !expectedAbsence && (
        chosen.recordCount !== refs.length || chosen.recordCount !== recordCount
        || (matchedCount !== null && chosen.matchedCount > matchedCount)
        // A case search needs a fresh projection even if an independent
        // reference read has the same total count and the profile has not loaded.
        || (matchedCount === null && scope.query !== '')
      );
      if (!stale && !differs) return;
      if (stale?.query === scope.query && stale.page === scope.page
          && stale.recordCount === recordCount && (matchedCount === null || stale.matchedCount === matchedCount)) return;
      invalidatedDirectory.current = {query:scope.query,page:scope.page,personId:selected,recordCount,matchedCount};
      setDirectoryRetry(x => x + 1);
    };
    const profileRead = Promise.resolve().then(() => publicDataProvider.loadPersonProfiles([selected], true));
    const refsRead = Promise.resolve().then(loadRefs).then(refs => { reconcile(refs); return refs; });
    void Promise.allSettled([profileRead, refsRead]).then(([profileResult, refResult]) => {
      if (!active) return;
      if (profileResult.status !== 'fulfilled' || refResult.status !== 'fulfilled') {
        setProfile({ status: 'error', person: null });
        return;
      }
      const person = profileResult.value.find(row => row.person.person_id === selected) ?? null;
      reconcile(refResult.value, person);
      setProfile(person ? { status: 'ready', person, refs: refResult.value } : { status: 'missing', person: null });
    });
    return () => { active = false; };
  }, [selected, profileRetry, hasDirectory]);
  useEffect(() => {
    if (selected && profile.status !== 'idle' && profile.status !== 'loading') {
      profileRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  }, [selected, profile.status]);

  const person = profile.person;
  const claims = verifiedPersonClaims(person, profile.refs);
  const rows = shown.rows.slice(0, pageSize);
  const first = rows[0];
  const more = directoryPage < 400 && shown.rows.length > pageSize;

  return <ArchiveDirectory number="05" theme="justice" title={en ? 'Judicial records' : '司法紀錄'}
    description={en ? 'Browse people with reviewed public court records. A record is not a finding of guilt.' : '依人物查看經公開審核的法院紀錄。收錄紀錄不等於有罪。'}>
    <div className="archive-panel">
      <input className="archive-search-field" type="search" value={q} maxLength={120}
        onChange={e => { const next=e.target.value; if(next.trim()!==query){selectedFromDirectory.current=null;invalidatedDirectory.current=null;setDirectoryPage(1);setSelected(null);setProfile(emptyProfile);} setQ(next); }}
        aria-label={en ? 'Search person or case' : '搜尋人物姓名或案號'} placeholder={en ? 'Name or case number' : '姓名／案號'} />
      <p className="mt-2 text-xs text-slate-400">
        {hasDirectory ? (en ? 'One entry per person; the count includes verified public court records, not convictions.' : '每位人物只列一次；筆數包含已公開核對的法院紀錄，不等於有罪判決數。')
          : (en ? 'The verified directory is unavailable in this preview; use the separate person search.' : '隔離驗收尚未連線完整司法索引，可使用下方人物查詢。')}
      </p>
    </div>
    {hasDirectory && <section className="archive-panel mt-3" aria-label={en ? 'People with public court records' : '收錄司法紀錄的人物'}>
      <p className="text-sm" role="status">
        {shown.status === 'loading' ? (en ? 'Loading people…' : '載入司法紀錄人物…')
          : shown.status === 'error' ? (en ? 'Judicial directory temporarily unavailable.' : '司法索引暫時無法載入。')
          : first ? (en ? first.total_people + ' people · ' + first.total_matching_records + ' matching court records' : '共 ' + first.total_people + ' 人 · ' + first.total_matching_records + (query ? ' 筆符合搜尋的法院紀錄' : ' 筆公開法院紀錄'))
          : (en ? 'No matching publicly listed court records.' : '本站未收錄符合條件的可公開法院紀錄。')}
      </p>
      {shown.status === 'error' && <button className="archive-action" onClick={() => { selectedFromDirectory.current = null; setDirectoryRetry(x => x + 1); setSelected(null); setProfile(emptyProfile); }}>{en ? 'Retry directory' : '重試司法索引'}</button>}
      {rows.map(row => <article key={row.person_id} data-judicial-person={row.person_id}
        className="flex flex-wrap gap-3 justify-between items-center border-t border-line py-3">
        <ArchivePerson name={row.person_name} personId={row.person_id}
          meta={[
            en ? row.record_count + ' court records' : '收錄 ' + row.record_count + ' 筆法院紀錄',
            query && row.matched_count !== row.record_count ? (en ? row.matched_count + ' match' : '本次符合 ' + row.matched_count + ' 筆') : '',
            row.latest_judgment_date ? (en ? 'Latest judgment date: ' + row.latest_judgment_date : '最近裁判日期：' + row.latest_judgment_date) : '',
          ].filter(Boolean).join(' · ')} />
        <button type="button" className="archive-action" onClick={() => select(row.person_id, row)}>
          {en ? 'View court records' : '查看司法紀錄'} →
        </button>
      </article>)}
      {directoryPage===400&&first&&first.total_people>400*pageSize&&<p className="text-xs text-slate-400">{en?'Narrow your search by name or case number to view further results.':'請以姓名或案號縮小搜尋範圍，查看其餘結果。'}</p>}
      {shown.status === 'ready' && (rows.length > 0 || directoryPage > 1) && <div className="flex justify-center gap-3 mt-2">
        <button className="archive-action" disabled={directoryPage === 1} onClick={() => { selectedFromDirectory.current = null; invalidatedDirectory.current = null; setDirectoryPage(p => p - 1); setSelected(null); setProfile(emptyProfile); }}>{en ? 'Previous' : '上一頁'}</button>
        <span className="self-center">{directoryPage}</span>
        <button className="archive-action" disabled={!more} onClick={() => { selectedFromDirectory.current = null; invalidatedDirectory.current = null; setDirectoryPage(p => p + 1); setSelected(null); setProfile(emptyProfile); }}>{en ? 'Next' : '下一頁'}</button>
      </div>}
    </section>}
    {usePersonFallback && <>
      {searchLoading && <p role="status" className="my-3">{en ? 'Searching people…' : '搜尋人物中…'}</p>}
      {searchError && <p role="alert" className="my-3">{en ? 'Could not search public people.' : '人物查詢失敗。'} <button className="archive-action" onClick={() => setSearchRetry(x => x + 1)}>{en ? 'Retry search' : '重試搜尋'}</button></p>}
      {results.length > 0 && <div className="archive-panel my-3">
        <p className="text-xs text-slate-400">{en ? 'General person search (does not imply a court record).' : '一般人物查詢（不代表該人物有司法紀錄）。'}</p>
        {results.map(row => <button key={row.id} type="button" onClick={() => { const id = personIdFromResult(row); if (id) select(id); }}
          className="block w-full text-left p-3 border-b border-line hover:bg-panel-alt">
          <strong>{row.title}</strong><small className="ml-2 text-slate-400">{row.subtitle}</small>
        </button>)}
      </div>}
    </>}
    {selected && <section ref={profileRef} className="archive-panel my-3" aria-label={en ? 'Judicial records search result' : '人物司法紀錄查詢結果'}>
      {profile.status === 'loading' && <p role="status">{en ? 'Loading reviewed records…' : '載入已核公開紀錄…'}</p>}
      {(profile.status === 'error' || profile.status === 'missing') && <p role="alert">
        {profile.status === 'missing' ? (en ? 'The public profile is unavailable.' : '目前無法取得該人物公開資料。') : (en ? 'Could not load the public records.' : '公開紀錄載入失敗。')}
        {' '}<button className="archive-action" onClick={() => setProfileRetry(x => x + 1)}>{en ? 'Retry records' : '重試紀錄'}</button>
      </p>}
      {person && <>
        <ArchivePerson personId={person.person.person_id} name={person.person.name} meta={claims.length > 0 ? (en ? 'Reviewed public court records' : '已核公開法院紀錄') : (en ? 'Public person profile' : '公開人物資料（未確認收錄法院紀錄）')} />
        <Link className="text-accent underline" to={'/people/' + person.person.person_id}>{en ? 'Full profile' : '完整人物頁'}</Link>
        {claims.length === 0 ? <p className="my-4">{en ? 'No publicly listed court records on this site; this does not establish absence of records.' : '本站尚未收錄可公開的法院紀錄，不代表沒有司法紀錄。'}</p>
          : claims.map(claim => {
            const p = legalRecordPresentation(claim.claim_value, claim.claim_json, { claimId: claim.claim_id, personId: claim.person_id, sourceUrl: claim.source_url });
            const classification = legalCaseClassification(claim.claim_json, p);
            const caseNumber = typeof claim.claim_json.caseNumber === 'string' ? claim.claim_json.caseNumber.trim().slice(0, 120) : '';
            const status = t(`person.legal.status.${classification.status}`);
            return <details className="border-t border-line p-3" key={claim.claim_id} data-judicial-claim={claim.claim_id}>
              <summary className="cursor-pointer break-words">{[caseNumber || (en ? 'Court record' : '法院紀錄'), p.judgmentDate || (en ? 'Judgment date not listed' : '裁判日期未收錄'), status].join(' · ')}</summary>
              <LegalRecordSummary legal={p} classification={classification} documentStatus={status} />
              {p.requiresMixed && !p.scopedHistoricalResult ? null : <JudicialEvidenceLinks claimJson={claim.claim_json} primary={claim.source_url} english={en} />}
              <a className="underline text-accent" href={claim.source_url!} rel="noreferrer" target="_blank">{en ? 'Court source' : '法院原始來源'} ↗</a>
            </details>;
          })}
      </>}
    </section>}
  </ArchiveDirectory>;
}
