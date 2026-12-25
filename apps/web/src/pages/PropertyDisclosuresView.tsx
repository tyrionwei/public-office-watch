import { useMemo, useState, type ReactNode, type CSSProperties } from 'react';
import { ArchivePortrait } from '../components/ArchiveDirectory';
import { CandidateSpriteCreditLink } from '../components/CandidateSpriteCreditLink';
import { Link, useSearchParams } from 'react-router-dom';
import { AppShell } from '../components/AppShell';
import { SectionPanel } from '../components/SectionPanel';
import { useI18n } from '../i18n';
import { propertyDebtCopy } from '../lib/propertyDisclosureDebt';
import { propertyValuationWarnings } from '../lib/propertyDisclosureValuation';
import { personPath } from '../routes/routePaths';
import type { OfficialPropertyLineage, PropertyRecord, PropertyBasis, PropertyCategory, PropertySample } from '../types/propertyDisclosure';

type PropertyDisclosureProps = {
  entries: readonly PropertyRecord[];
  getSummary: (entry: PropertyRecord) => PropertySample | undefined;
  directoryPath: string;
  localPreview?: boolean;
};
export const propertyCitiesEn: Record<string, string> = {
  臺北市: 'Taipei', 新北市: 'New Taipei', 桃園市: 'Taoyuan', 臺中市: 'Taichung', 臺南市: 'Tainan', 高雄市: 'Kaohsiung',
  基隆市: 'Keelung', 新竹市: 'Hsinchu City', 嘉義市: 'Chiayi City', 新竹縣: 'Hsinchu County', 苗栗縣: 'Miaoli',
  彰化縣: 'Changhua', 南投縣: 'Nantou', 雲林縣: 'Yunlin', 嘉義縣: 'Chiayi County', 屏東縣: 'Pingtung',
  宜蘭縣: 'Yilan', 花蓮縣: 'Hualien', 臺東縣: 'Taitung', 澎湖縣: 'Penghu', 金門縣: 'Kinmen', 連江縣: 'Lienchiang',
};
const labelFor = (entry: PropertyRecord, en: boolean) => {
  const office = entry.office === 'mayor' ? (en ? 'Mayor' : '首長') : (en ? 'D' + entry.district : '第' + entry.district + '區');
  return entry.year + ' · ' + (en ? propertyCitiesEn[entry.city] ?? entry.city : entry.city) + ' · ' + office + ' #' + entry.number;
};
const versionText = (count: number, en: boolean) => count > 1
  ? (en ? count + ' filings · version unconfirmed' : count + ' 份原件 · 版本待核')
  : (en ? 'Official PDF only · amounts not transcribed' : '僅有官方原件，金額尚未整理');
const pageSize = 24;
type PropertySort = 'assets-desc' | 'assets-asc' | 'debt-desc' | 'debt-asc' | 'ballot';
const defaultSort: PropertySort = 'assets-desc';
const propertySortOptions: readonly PropertySort[] = ['assets-desc', 'assets-asc', 'debt-desc', 'debt-asc', 'ballot'];
const nameQueryLimit = 120;
function isPropertySort(value: string | null): value is PropertySort {
  return propertySortOptions.some((item) => item === value);
}
const officeLabel = (office: string, en: boolean) =>
  office === 'mayor' ? (en ? 'Mayor / magistrate' : '縣市長')
    : office === 'council' ? (en ? 'Councilor' : '議員') : office;

function compareAmounts(a: number | null | undefined, b: number | null | undefined, descending: boolean) {
  if (a == null) return b == null ? 0 : 1;
  if (b == null) return -1;
  return descending ? b - a : a - b;
}
function OfficialLinks({ entry, en, lineage }: { entry: PropertyRecord; en: boolean; lineage?: OfficialPropertyLineage }) {
  if (lineage) {
    const links = [
      { url: lineage.originalUrl, label: en ? 'Original financial schedules (PDF)' : '原申報財產明細（PDF）' },
      { url: lineage.correctionUrl, label: en ? 'Official correction page (PDF)' : '官方更正頁（PDF）' },
    ];
    return <>{links.map(({ url, label }) => (
      <a key={url} className="inline-flex min-h-11 items-center text-accent underline" href={url} target="_blank" rel="noreferrer">{label}</a>
    ))}</>;
  }
  return <>{entry.officials.map((url, index) => (
    <a key={url} className="inline-flex min-h-11 items-center text-accent underline" href={url} target="_blank" rel="noreferrer">
      {en ? 'Official filing PDF' : '中選會申報原件（PDF）'}{entry.officials.length > 1 ? ' ' + (index + 1) : ''}
    </a>
  ))}</>;
}

function PropertyCorrectionNote({ en }: { en: boolean }) {
  return <p data-property-correction className="mt-2 text-xs text-slate-400">{en
    ? 'The official correction updates basic details only. The asset and debt summary uses the financial schedules in the original filing.'
    : '官方更正件只更新基本資料；財產與債務摘要仍依原申報的財產明細。'}</p>;
}

function PropertySourceOnlyCard({ entry, en, linkProfile = false }: {entry: PropertyRecord; en: boolean; linkProfile?: boolean}) {
  return <article className="rounded border border-line/70 bg-bg/45 p-3">
    <h4 className="font-display text-lg text-fg">{entry.name}</h4>
    <p className="text-sm text-slate-400">{labelFor(entry, en)}</p>
    <p className="mt-2 text-sm text-slate-400">{versionText(entry.officials.length, en)}</p>
    <div className="mt-1 flex flex-wrap gap-3 text-sm">
      <OfficialLinks entry={entry} en={en} />
      {linkProfile && entry.personId && <Link className="inline-flex min-h-11 items-center text-accent underline" to={personPath(entry.personId)}>{en ? 'Person profile' : '人物頁'}</Link>}
    </div>
  </article>;
}


const money = (value: number | null) => value === null ? '—' : 'NT$' + value.toLocaleString('en-US');
function compactMoneyZh(value: number) {
  const yi = Math.floor(value / 100_000_000);
  const wan = Math.floor((value % 100_000_000) / 10_000);
  const yuan = value % 10_000;
  return (yi ? yi + '億' : '') + (wan ? wan + '萬' : '') + (yuan || (!yi && !wan) ? String(yuan) : '') + '元';
}

const control = 'min-h-11 min-w-0 rounded border border-line bg-bg px-3 py-2 text-fg focus:outline-none focus:ring-2 focus:ring-accent';

const categories: Record<PropertyCategory['category'], [string, string]> = {
  land: ['土地', 'Land'], buildings: ['建物', 'Buildings'], deposits: ['存款', 'Deposits'],
  securities: ['有價證券', 'Securities'], investment: ['事業投資', 'Business investments'],
  insurance: ['保險', 'Insurance'], vehicles: ['汽車', 'Vehicles'], cash: ['現金', 'Cash'],
  valuables: ['珠寶、古董等', 'Valuables'], receivables: ['債權', 'Receivables'], vessels: ['船舶', 'Vessels'],
  aircraft: ['航空器', 'Aircraft'], virtualAssets: ['虛擬資產', 'Virtual assets'],
};
const bases: Record<PropertyBasis, [string, string]> = {
  declared: ['依申報值整理', 'From declared amounts'],
  estimate: ['民間估值', 'Third-party valuation'],
  mixed: ['申報值與民間估值混合', 'Declared and estimated amounts'],
  unvalued: ['未提供可估值金額', 'No amount available for valuation'],
  compiled: ['民間彙整金額', 'Third-party compilation'],
};

function AmountWarnings({ row, en }: { row: PropertySample; en: boolean }) {
  if (!row.amountUnderReview && !row.excludedAnomalousAmounts) return null;
  return <ul className="mt-2 space-y-1 text-xs text-amber-300" data-property-amount-warnings>
    {row.amountUnderReview && <li>{en ? 'Source warning: some amounts are unusually large and are still being checked against the official filing.' : '來源提醒：部分數字異常偏高，仍在比對官方申報原件。'}</li>}
    {row.excludedAnomalousAmounts && <li>{en ? 'The source excluded some anomalous amounts from the compilation.' : '來源提醒：部分金額因原件數字異常，未計入。'}</li>}
  </ul>;
}

function AssetBreakdown({ row, en }: { row: PropertySample; en: boolean }) {
  const lang = en ? 1 : 0;
  const valuationWarnings = propertyValuationWarnings(row.valuationLimits, en);
  const realEstate = row.categories.filter(({ category }) => category === 'land' || category === 'buildings');
  const others = row.categories.filter(({ category }) => category !== 'land' && category !== 'buildings');
  const assetLine = (item: PropertyCategory) => (
    <div key={item.category} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b border-line/50 py-2 text-sm">
      <dt><span className="block font-medium text-fg">{categories[item.category][lang]}</span>
        <span className="block text-xs text-slate-400">{en ? item.count + ' entries' : item.count + ' 筆'} · {bases[item.basis][lang]}{(item.unvalued ?? 0) > 0 && item.amount !== null ? (en ? ' · ' + item.unvalued + ' not valued' : ' · ' + item.unvalued + ' 筆未估值') : ''}</span>
      </dt>
      <dd className="text-right tabular-nums text-fg">{item.amount === null ? (en ? 'Not valued' : '未估值') : money(item.amount)}</dd>
    </div>
  );
  return (
    <section data-asset-breakdown className="mt-4 border-t border-line/70 pt-3">
      <h5 className="font-semibold text-fg">{en ? 'Asset breakdown' : '財產分類'}</h5>
      <p className="mt-2 text-xs font-semibold text-accent">{en ? 'Real estate' : '房地產'}</p>
      <dl>{realEstate.map(assetLine)}</dl>
      <ul className="space-y-1 py-2 text-xs text-slate-400">
        {row.bundled.land > 0 && <li>{en ? row.bundled.land + ' land entries are included in building values.' : row.bundled.land + ' 筆土地已併入建物估值，不另計。'}</li>}
        {row.bundled.buildings > 0 && <li>{en ? row.bundled.buildings + ' building entries are included in shared purchase totals.' : row.bundled.buildings + ' 筆建物已併入合購金額，不另計。'}</li>}
        {row.hasBundledEntries && row.bundled.land === 0 && row.bundled.buildings === 0 && <li>{en ? 'Some entries are bundled in the source totals.' : '來源已註明部分不動產合併計價。'}</li>}
        {row.bundled.landOverlapUncertain && <li>{en ? 'The source notes that potential overlap between land and building values remains unresolved.' : '資料來源註明：部分土地與建物金額是否重複，尚待確認。'}</li>}
      </ul>
      {valuationWarnings.length > 0 && <ul data-property-valuation-limits className="space-y-1 pb-2 text-xs text-slate-400">
        {valuationWarnings.map(({ flag, label }) => <li key={flag}>{label}</li>)}
      </ul>}
      <dl>{others.map(assetLine)}</dl>
    </section>
  );
}

function PropertyCard({ row, entry, linkProfile = false }: { row: PropertySample; entry: PropertyRecord; linkProfile?: boolean }) {
  const en = useI18n().language === 'en';
  const debt = propertyDebtCopy(row, en);
  return (
    <article className="min-w-0 rounded border border-line/70 bg-bg/45 p-3 sm:p-4">
      <header className="flex items-center gap-3">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded border border-accent/50 font-display text-accent">{row.name[0]}</span>
        <div>
          <h4 className="font-display text-lg text-fg">{row.name}</h4>
          <p className="text-sm text-slate-400">{labelFor(entry, en)}</p>
        </div>
      </header>
      <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
        <div className="min-w-0 rounded bg-panel/80 p-2"><dt className="text-slate-400">{en ? 'Third-party estimate' : '民間推估資產'}</dt><dd className="break-words font-semibold tabular-nums text-fg">{money(row.estimate)}</dd></div>
        <div className="min-w-0 rounded bg-panel/80 p-2"><dt className="text-slate-400">{debt.label}</dt><dd className="break-words font-semibold tabular-nums text-fg">{money(row.debt)}</dd><dd className="text-xs text-slate-400">{en ? row.debtCount + " valued entries" : row.debtCount + " 筆有金額"}{(row.debtUnvalued ?? 0) > 0 ? (en ? " · " + row.debtUnvalued + " not valued" : " · " + row.debtUnvalued + " 筆未估值") : ""}</dd></div>
        <div className="col-span-2 text-slate-400"><dt className="inline">{en ? 'Filing date: ' : '申報日期：'}</dt><dd className="inline">{row.date ? <time dateTime={row.date}>{row.date}</time> : (en ? 'Unknown' : '未載明')}</dd></div>
      </dl>
      {debt.detail && <p data-property-debt-limit className="mt-2 text-xs text-slate-400">{debt.detail}</p>}
      <AmountWarnings row={row} en={en} />
      <AssetBreakdown row={row} en={en} />
      {row.officialLineage && <PropertyCorrectionNote en={en} />}
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <OfficialLinks entry={entry} en={en} lineage={row.officialLineage} />
        {linkProfile && row.personId && <Link className="inline-flex min-h-11 items-center px-2 text-accent underline" to={personPath(row.personId)}>{en ? 'Person profile' : '人物頁'}</Link>}
      </div>
    </article>
  );
}

const comparisonGrid = 'archive-property-grid';

function PropertyComparisonRow({ entry, row, en }: { entry: PropertyRecord; row?: PropertySample; en: boolean }) {
  const debt = row ? propertyDebtCopy(row, en) : null;
  const numeric = (amount: number | null) => amount === null ? '—' : en ? amount.toLocaleString('en-US') : compactMoneyZh(amount);
  return (
    <details data-property-comparison-row className="group border-t border-line/70">
      <summary className={comparisonGrid + ' archive-property-summary cursor-pointer list-none items-center py-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden'}>
        <span className="archive-list-person min-w-0"><ArchivePortrait personId={entry.personId} name={row?.name ?? entry.name}/><span className="min-w-0">
          <span data-property-candidate-name className="block break-words font-semibold leading-tight text-fg">{row?.name ?? entry.name}</span>
          <span className="block text-[11px] leading-tight text-slate-400">{labelFor(entry, en)}</span>
        </span></span>
        {row ? <>
          <span aria-label={(en ? 'Estimated assets: ' : '推估資產：') + money(row.estimate)} className="break-all text-right text-[11px] font-semibold tabular-nums text-fg sm:text-sm">{numeric(row.estimate)}{(row.amountUnderReview || row.excludedAnomalousAmounts) && <span className="block break-normal text-[10px] font-normal leading-tight text-amber-300">{row.amountUnderReview ? (en ? 'Under review' : '金額待核') : (en ? 'Exclusions' : '有金額排除')}</span>}</span>
          <span aria-label={[debt?.label, money(row.debt), debt?.badge].filter(Boolean).join(' ')} className="break-all text-right text-[11px] tabular-nums text-fg sm:text-sm">{numeric(row.debt)}{debt?.badge && <span className="block text-[10px] leading-none text-slate-400">{debt.badge}</span>}</span>
        </> : <span className="col-span-2 text-right text-xs text-slate-400">
          {entry.officials.length > 1 ? (en ? 'Version unconfirmed' : '版本待核') : (en ? 'PDF only' : '僅原件')}
        </span>}
        <span aria-hidden="true" className="text-center text-xs text-accent group-open:rotate-180">⌄</span>
      </summary>
      <div className="px-3 pb-3">
        {row ? <>
          <p className="mb-1 text-xs text-slate-400" data-property-exact-totals>{en ? 'Estimated assets' : '推估資產'} {money(row.estimate)} · {debt?.label} {money(row.debt)}</p>
          {debt?.detail && <p data-property-debt-limit className="mb-1 text-xs text-slate-400">{debt.detail}</p>}
          <p className="text-xs text-slate-400">{en ? 'Filed ' : '申報 '}{row.date ? <time dateTime={row.date}>{row.date}</time> : (en ? 'Unknown' : '未載明')} · {en ? row.debtCount + ' valued debt entries' : '債務 ' + row.debtCount + ' 筆有金額'}{(row.debtUnvalued ?? 0) > 0 ? (en ? ' · ' + row.debtUnvalued + ' not valued' : ' · ' + row.debtUnvalued + ' 筆未估值') : ''}</p>
          <AmountWarnings row={row} en={en} />
          <AssetBreakdown row={row} en={en} />
          {row.officialLineage && <PropertyCorrectionNote en={en} />}
        </> : <p className="text-xs text-slate-400">{versionText(entry.officials.length, en)}</p>}
        <div className="mt-2 flex flex-wrap gap-3 text-sm">
          <OfficialLinks entry={entry} en={en} lineage={row?.officialLineage} />
          {entry.personId && <Link className="inline-flex min-h-11 items-center text-accent underline" to={personPath(entry.personId)}>{en ? 'Person profile' : '人物頁'}</Link>}<CandidateSpriteCreditLink personId={entry.personId}/>
        </div>
      </div>
    </details>
  );
}

function PropertyCredit({ rows }: { rows: readonly PropertySample[] }) {
  const en = useI18n().language === 'en';
  return <footer data-property-credit className="mt-4 space-y-1 border-t border-line/70 pt-3 text-xs leading-relaxed text-slate-400">
    <p>{en ? 'Figures are third-party estimates or summaries, not official totals. POW excerpted and rearranged the data.' : '數字為民間估值或整理，並非官方認定；POW 摘錄並重排欄位，未重新估價。'}</p>
    <p>{en ? 'A filing may include a spouse and minor children. Only valued assets are summed, and debts are shown separately, not deducted.' : '申報範圍可能包含配偶與未成年子女。合計僅計有估值的項目，債務另列、未扣除，不等於個人淨資產。'}</p>
    <p>{en ? 'Data: ' : '資料來源：'}<a className="text-accent underline" href="https://gazette2026.taiwangogo.tw/data-sources/">{en ? 'Taiwan Forward, 2026 Citizen Election Gazette' : '台灣前進《2026 民間版選舉公報》'}</a> · <a className="text-accent underline" href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
    </p>
    <details>
      <summary className="cursor-pointer text-accent">{en ? 'Source pages for these records' : '各筆民間摘要來源'}</summary>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
        {rows.map((row) => <a key={row.id} className="text-accent underline" href={row.civil}>{row.name}</a>)}
      </div>
    </details>
  </footer>;
}

export function ProfilePropertyDisclosures({ personId, entries, getSummary, directoryPath, localPreview = false, placeholder, fallback }: PropertyDisclosureProps & { personId: string; placeholder?: boolean; fallback?: ReactNode }) {
  const en = useI18n().language === 'en';
  const rows = entries.filter((row) => row.personId === personId).sort((a, b) => b.year - a.year);
  if (!rows.length) return fallback ?? null;
  const summaries = rows.flatMap((row) => getSummary(row) ?? []);
  return (
    <div className="space-y-4">
      {localPreview && placeholder && <>
        <h2 className="font-display text-2xl text-fg">{summaries[0]?.name ?? rows[0].name}</h2>
        <p className="text-sm text-slate-400">{en ? 'Local preview: full profile not loaded.' : '本機預覽：此處未載入完整人物資料。'}</p>
      </>}
      <div data-profile-property className="hidden md:block">
        <SectionPanel title={en ? 'Asset disclosures' : '財產申報'} eyebrow={en ? (localPreview ? 'Candidate filings by election · local preview' : 'Candidate filings by election') : (localPreview ? '各屆候選人申報 · 本機預覽' : '各屆候選人申報')}>
          <div className="space-y-2">{rows.map((entry) => {
            const row = getSummary(entry);
            return row ? <PropertyCard key={entry.id} row={row} entry={entry} /> : <PropertySourceOnlyCard key={entry.id} entry={entry} en={en} />;
          })}</div>
          {summaries.length > 0 && <PropertyCredit rows={summaries} />}
        </SectionPanel>
      </div>
      <Link to={directoryPath + '?' + new URLSearchParams({ year: String(rows[0].year), filing: rows[0].id }).toString()} className="text-accent underline md:hidden">{en ? 'Asset disclosures' : '查看財產申報專區'}</Link>
    </div>
  );
}

export function PropertyDisclosuresDirectory(props: PropertyDisclosureProps) {
  const [params] = useSearchParams();
  return <PropertyDisclosuresDirectoryContent key={params.toString()} {...props} params={params} />;
}

function PropertyDisclosuresDirectoryContent({ entries, getSummary, directoryPath, localPreview = false, params }: PropertyDisclosureProps & { params: URLSearchParams }) {
  const propertyYears = useMemo(() => [...new Set(entries.map((row) => row.year))].sort((a, b) => b - a), [entries]);
  const propertyCities = useMemo(() => [...new Set(entries.map((row) => row.city))], [entries]);
  const en = useI18n().language === 'en';
  const [city, setCity] = useState(() => propertyCities.find((item) => item === params.get('city')) ?? '');
  const [year, setYear] = useState(() => params.get('year') === '0' ? 0 : propertyYears.find((item) => String(item) === params.get('year')) ?? propertyYears[0] ?? 0);
  const [filingId, setFilingId] = useState(() => (params.get('filing') ?? '').slice(0, 120));
  const [query, setQuery] = useState(() => (params.get('name') ?? '').slice(0, nameQueryLimit));
  const [office, setOffice] = useState(() => {
    const value = params.get('office');
    return entries.some((entry) => (!year || entry.year === year) && entry.office === value) ? value ?? '' : '';
  });
  const [district, setDistrict] = useState(() => {
    const value = params.get('district');
    return city && entries.some((entry) => (!year || entry.year === year) && entry.city === city
      && (!office || entry.office === office) && String(entry.district) === value) ? value ?? '' : '';
  });
  const [filter, setFilter] = useState(() => {
    const value = params.get('data');
    return value === 'summary' || value === 'version' ? value : 'all';
  });
  const [sort, setSort] = useState<PropertySort>(() => {
    const value = params.get('sort');
    return isPropertySort(value) ? value : defaultSort;
  });
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selected,setSelected]=useState<string[]>([]);const [compare,setCompare]=useState(false);
  const toggleCompare=(id:string)=>setSelected(items=>items.includes(id)?items.filter(x=>x!==id):items.length<3?[...items,id]:items);
  const [share, setShare] = useState<{ status: 'copied' | 'manual'; url: string } | null>(null);
  const [page, setPage] = useState(() => {
    const value = Number(params.get('page'));
    return Number.isSafeInteger(value) && value >= 1 ? value : 1;
  });
  const q = query.trim().toLocaleLowerCase();
  const summaries = useMemo(() => new Map(entries.map((entry) => [entry.id, getSummary(entry)])), [entries, getSummary]);
  const offices = [...new Set(entries.filter((entry) => !year || entry.year === year).map((entry) => entry.office))].sort();
  const districts = city ? [...new Set(entries
    .filter((entry) => (!year || entry.year === year) && entry.city === city && (!office || entry.office === office))
    .map((entry) => entry.district))].sort((a, b) => a - b) : [];
  const filterCount = [q, city, office, district, filter !== 'all', year !== propertyYears[0]].filter(Boolean).length;
  const resetAfterFilter = () => { setFilingId(''); setSort(defaultSort); setPage(1); setShare(null); };
  const rows = entries.filter((row) => (!filingId || row.id === filingId) && (!year || row.year === year) && (!city || row.city === city)
    && (!office || row.office === office) && (!district || String(row.district) === district)
    && (!q || [row.name, row.alternate, summaries.get(row.id)?.name].some((name) => name?.toLocaleLowerCase().includes(q)))
    && (filter === 'all' || (filter === 'summary' ? Boolean(summaries.get(row.id)) : row.officials.length > 1 && !summaries.get(row.id))))
    .sort((a, b) => {
      if (sort === 'ballot') return a.number - b.number;
      const field = sort.startsWith('assets') ? 'estimate' : 'debt';
      return compareAmounts(summaries.get(a.id)?.[field], summaries.get(b.id)?.[field], sort.endsWith('-desc'));
    });
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const shown = rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const displayedSummaries = shown.flatMap((entry) => summaries.get(entry.id) ?? []);

  async function copyFilteredLink() {
    const url = new URL(directoryPath, window.location.origin);
    url.searchParams.set('year', String(year));
    if (filingId) url.searchParams.set('filing', filingId);
    if (query.trim()) url.searchParams.set('name', query.trim());
    if (city) url.searchParams.set('city', city);
    if (office) url.searchParams.set('office', office);
    if (district) url.searchParams.set('district', district);
    if (filter !== 'all') url.searchParams.set('data', filter);
    url.searchParams.set('sort', sort);
    if (currentPage > 1) url.searchParams.set('page', String(currentPage));
    const link = url.toString();
    try {
      await navigator.clipboard.writeText(link);
      setShare({ status: 'copied', url: link });
    } catch {
      setShare({ status: 'manual', url: link });
    }
  }
  return (
    <AppShell>
      <section className="mx-auto mt-3 max-w-none space-y-3 md:mt-5 md:space-y-5 archive-directory archive-dir-assets" data-property-directory>
        <header className="archive-page-heading"><p className="text-sm text-slate-400">{en ? (localPreview ? 'Candidate filings · local preview' : 'Candidate filings') : (localPreview ? '各屆候選人申報 · 本機預覽' : '各屆候選人申報')}</p><h1 className="mt-1 font-display text-3xl text-fg">{en ? 'Asset disclosures' : '財產申報'}</h1></header>
        <p className="text-xs text-slate-400">{en ? 'Estimated assets are not personal net worth.' : '推估資產不等於個人淨資產。'}</p>
        <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 md:grid-cols-4 md:gap-3 [&>label]:min-w-0 [&_input]:min-w-0 [&_select]:min-w-0">
          <button type="button" aria-expanded={mobileFiltersOpen} onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="min-h-11 self-end rounded border border-line px-1 text-sm text-accent focus:outline-none focus:ring-2 focus:ring-accent md:hidden">
            {en ? 'Filters' : '篩選'}{filterCount
              ? ' (' + filterCount + ')' : ''}
          </button>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'Candidate name' : '候選人姓名'}<input className={control + ' w-full text-sm'} type="search" maxLength={nameQueryLimit} aria-label={en ? 'Candidate name' : '候選人姓名'} value={query} onChange={(event) => { setQuery(event.target.value); resetAfterFilter(); }} /></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'County or city' : '縣市'}<select className={control + ' w-full text-sm'} aria-label={en ? 'County or city' : '縣市'} value={city} onChange={(event) => { setCity(event.target.value); setDistrict(''); resetAfterFilter(); }}>
            <option value="">{en ? 'All counties and cities' : '全部縣市'}</option>
            {propertyCities.map((item) => <option key={item} value={item}>{en ? propertyCitiesEn[item] ?? item : item}</option>)}
          </select></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'Election year' : '選舉年份'}<select className={control + ' w-full text-sm'} aria-label={en ? 'Election year' : '選舉年份'} value={year} onChange={(event) => { setYear(Number(event.target.value)); setOffice(''); setDistrict(''); resetAfterFilter(); }}>
            <option value={0}>{en ? 'All years' : '全部'}</option>
            {propertyYears.map((item) => <option key={item} value={item}>{item}</option>)}
          </select></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'Office sought' : '參選職位'}<select className={control + ' w-full text-sm'} aria-label={en ? 'Office sought' : '參選職位'} value={office} onChange={(event) => { setOffice(event.target.value); setDistrict(''); resetAfterFilter(); }}>
            <option value="">{en ? 'All offices' : '全部職位'}</option>
            {offices.map((item) => <option key={item} value={item}>{officeLabel(item, en)}</option>)}
          </select></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'Electoral district' : '選區'}<select className={control + ' w-full text-sm disabled:opacity-60'} disabled={!districts.length} aria-label={en ? 'Electoral district' : '選區'} value={district} onChange={(event) => { setDistrict(event.target.value); resetAfterFilter(); }}>
            <option value="">{city ? (en ? 'All districts' : '全部選區') : (en ? 'Select county or city' : '先選縣市')}</option>
            {districts.map((item) => <option key={item} value={item}>{item === 0 ? (en ? 'At large' : city.endsWith('市') ? '全市' : '全縣') : (en ? 'District ' + item : '第' + item + '選區')}</option>)}
          </select></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'col-span-2 grid gap-1 text-sm md:col-span-1'}>{en ? 'Sort by' : '排序'}<select className={control + ' w-full text-sm'} aria-label={en ? 'Sort by' : '排序'} value={sort} onChange={(event) => { if (isPropertySort(event.target.value)) setSort(event.target.value); setPage(1); setShare(null); }}>
            <option value="assets-desc">{en ? 'Est. assets ↓' : '推估資產 ↓'}</option>
            <option value="assets-asc">{en ? 'Est. assets ↑' : '推估資產 ↑'}</option>
            <option value="debt-desc">{en ? 'Known debt ↓' : '已知債務 ↓'}</option>
            <option value="debt-asc">{en ? 'Known debt ↑' : '已知債務 ↑'}</option>
            <option value="ballot">{en ? 'Ballot number ↑' : '號次 ↑'}</option>
          </select></label>
          <label className={mobileFiltersOpen ? 'grid gap-1 text-sm' : 'hidden gap-1 text-sm md:grid'}>{en ? 'Data availability' : '資料狀態'}<select className={control + ' w-full text-sm'} aria-label={en ? 'Data availability' : '資料狀態'} value={filter} onChange={(event) => { setFilter(event.target.value); resetAfterFilter(); }}>
            <option value="all">{en ? 'All' : '全部資料'}</option><option value="summary">{en ? 'Category summary' : '有分類摘要'}</option><option value="version">{en ? 'Version unconfirmed' : '版本待核'}</option>
          </select></label>
        </div>
        {filingId && <button type="button" onClick={resetAfterFilter} className="min-h-11 text-sm text-accent underline underline-offset-4">
          {en ? 'Only this filing · show all' : '限定這筆申報 · 查看全部'}
        </button>}
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <p role="status" className="text-sm text-slate-400">{en ? rows.length + ' matching records' : '符合條件 ' + rows.length + ' 筆'}</p>
          {!localPreview && <button type="button" onClick={() => void copyFilteredLink()} className="min-h-11 px-1 text-sm text-accent underline underline-offset-4">
            {en ? 'Copy filtered link' : '複製篩選連結'}
          </button>}
          <button className="archive-action primary" disabled={selected.length<2} onClick={()=>setCompare(true)}>{en?'Compare':'比較'} ({selected.length}/3)</button>
        </div>
        {share?.status === 'copied' && <p aria-live="polite" className="text-xs text-slate-400">{en ? 'Filtered link copied.' : '已複製篩選連結。'}</p>}
        {share?.status === 'manual' && <label className="grid gap-1 text-sm text-slate-400">{en ? 'Select and copy this link manually' : '請手動選取並複製連結'}
          <input readOnly value={share.url} onFocus={(event) => event.currentTarget.select()} className={control + ' w-full text-sm'} />
        </label>}
        {compare&&selected.length>=2&&<section className="archive-panel"><header className="flex items-center justify-between mb-3"><h2 className="font-bold">{en?'Compare candidates':'選取人物比較'}</h2><button className="archive-action" onClick={()=>setCompare(false)}>{en?'Collapse':'收起'}</button></header><div className="archive-compare-grid" data-cols={selected.length} style={{'--cols':selected.length} as CSSProperties}>{selected.map(id=>{const entry=entries.find(x=>x.id===id)!;const row=summaries.get(id);const debt=row?propertyDebtCopy(row,en):null;const fmt=(v:number|null|undefined)=>v==null?'—':en?money(v):compactMoneyZh(v);return <article className="archive-compare-card" key={id}><div className="archive-list-person flex-wrap"><ArchivePortrait name={entry.name} personId={entry.personId}/><div><h2>{entry.name}</h2><small>{labelFor(entry,en)}</small><CandidateSpriteCreditLink personId={entry.personId}/></div></div><dl className="space-y-2 my-3 text-sm"><div><dt>{en?'Estimated assets':'推估資產'}</dt><dd className="font-bold text-accent break-words">{row?fmt(row.estimate):en?'PDF only':'僅原件'}</dd></div><div><dt>{debt?.label??(en?'Known debt':'已知債務')}</dt><dd className="font-bold text-accent break-words">{fmt(row?.debt)}</dd>{debt?.detail&&<p className="text-xs text-slate-400">{debt.detail}</p>}</div>{Object.entries(categories).map(([k,name])=>{const c=row?.categories.find(x=>x.category===k);return <div key={k}><dt>{name[en?1:0]}</dt><dd className="font-bold text-accent break-words">{c?c.amount===null?(en?'Not valued':'未估值'):fmt(c.amount):'—'}</dd></div>})}</dl>{row&&<AmountWarnings row={row} en={en}/>}<OfficialLinks entry={entry} en={en} lineage={row?.officialLineage}/>{entry.personId&&<Link className="text-accent underline block" to={personPath(entry.personId)}>{en?'Person profile':'人物頁'}</Link>}</article>})}</div><PropertyCredit rows={selected.flatMap(id=>summaries.get(id)??[])}/><p className="text-xs text-slate-400 mt-3">{en?'— indicates unavailable data, not zero.':'— 代表資料未列，不等於零。'}</p><button className="archive-action mt-2" onClick={()=>{setSelected([]);setCompare(false)}}>{en?'Clear selection':'清除選取'}</button></section>}
        <div data-property-mobile-list data-property-desktop-list className="archive-panel p-0">
          <div className="archive-property-entry"><span></span><div className={comparisonGrid+' items-end py-2 text-xs text-slate-400'}><span>{en?'Candidate':'候選人／職位・選區'}</span><span className="text-right">{en?'Est. assets':'推估資產'}</span><span className="text-right">{en?'Debt':'已知債務'}</span></div></div>
          {shown.map(entry=><div key={entry.id} className="archive-property-entry"><input className="archive-property-check" type="checkbox" aria-label={(en?'Compare ':'選取比較 ')+entry.name} checked={selected.includes(entry.id)} disabled={selected.length>=3&&!selected.includes(entry.id)} onChange={()=>toggleCompare(entry.id)}/><PropertyComparisonRow entry={entry} row={summaries.get(entry.id)} en={en}/></div>)}
        </div>
        {pageCount > 1 && <nav aria-label={en ? 'Results pages' : '結果頁碼'} className="flex items-center justify-between gap-2 text-sm">
          <button type="button" className="min-h-11 px-3 text-accent disabled:opacity-50" disabled={currentPage === 1} onClick={() => {setPage(currentPage - 1);setShare(null);window.scrollTo(0, 0);}}>{en ? 'Previous' : '上一頁'}</button>
          <span>{currentPage} / {pageCount}</span>
          <button type="button" className="min-h-11 px-3 text-accent disabled:opacity-50" disabled={currentPage === pageCount} onClick={() => {setPage(currentPage + 1);setShare(null);window.scrollTo(0, 0);}}>{en ? 'Next' : '下一頁'}</button>
        </nav>}
        {displayedSummaries.length > 0 && <PropertyCredit rows={displayedSummaries} />}
      </section>
    </AppShell>
  );
}
