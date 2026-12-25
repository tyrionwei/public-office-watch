import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { featureShortcuts } from '../lib/searchShortcuts';
import { useI18n } from '../i18n';
import { toPartyThemeKey } from '../lib/personData';
import { publicDataProvider } from '../lib/publicData';
import type { PublicSearchResult } from '../lib/publicDataProvider';
import { partyTheme } from '../styles/partyThemes';

const resultTypeOrder: PublicSearchResult['type'][] = ['party', 'election', 'region', 'person', 'company'];
const resultTypeLabelKeys: Record<PublicSearchResult['type'], 'search.type.party' | 'search.type.election' | 'search.type.region' | 'search.type.person' | 'search.type.company'> = {
  party: 'search.type.party',
  election: 'search.type.election',
  region: 'search.type.region',
  person: 'search.type.person',
  company: 'search.type.company',
};

const searchExampleKeys = [
  'search.example.person',
  'search.example.party',
  'search.example.election',
  'search.example.region',
] as const;

type GlobalSearchProps = {
  autoFocus?: boolean;
  inlineResults?: boolean;
  id?: string;
  onNavigate?: () => void;
};

export function GlobalSearch({ autoFocus = false, inlineResults = false, id = 'global-search', onNavigate }: GlobalSearchProps) {
  const { t, language } = useI18n();
  const [query, setQuery] = useState('');
  const [isFocused, setIsFocused] = useState(false);
  const [results, setResults] = useState<PublicSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [requestVersion, setRequestVersion] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const normalizedQuery = query.trim();
    setLoadError(false);

    if (normalizedQuery.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    const timeoutId = window.setTimeout(() => {
      void publicDataProvider.searchPublicRecords(normalizedQuery)
        .then((nextResults) => {
          if (active) setResults(nextResults);
        })
        .catch((error: unknown) => {
          if (active) {
            setResults([]);
            setLoadError(true);
          }
          if (import.meta.env.DEV) console.warn('Failed to search public records', error);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timeoutId);
    };
  }, [query, requestVersion]);

  const showPanel = isFocused;
  const shortcuts = featureShortcuts(query, import.meta.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES === 'true');

  const groupedResults = useMemo(
    () =>
      resultTypeOrder
        .map((type) => ({
          type,
          results: results.filter((result) => result.type === type),
        }))
        .filter((group) => group.results.length > 0),
    [results],
  );

  return (
    <div
      className={inlineResults ? 'relative flex min-h-0 min-w-0 flex-1 flex-col' : 'relative min-w-0 flex-1'}
      onFocus={() => setIsFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsFocused(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          inputRef.current?.focus();
          setIsFocused(false);
        }
      }}
    >
      <label htmlFor={id} className="sr-only">
        {t('search.placeholder')}
      </label>
      <div className="pixel-corners flex min-h-14 shrink-0 items-center gap-2 border border-line/80 bg-bg/55 px-3 shadow-[inset_0_0_18px_rgba(114,232,255,0.08)] focus-within:border-accent/70 focus-within:ring-2 focus-within:ring-accent/20">
        <span className="font-display text-sm text-signal" aria-hidden="true">
          ⌕
        </span>
        <input
          ref={inputRef}
          id={id}
          type="search"
          autoFocus={autoFocus}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsFocused(true);
          }}
          placeholder={t('search.placeholder')}
          className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-slate-500"
        />
      </div>

      {showPanel ? (
        <div data-testid="global-search-results" className={`pixel-corners overflow-auto border border-accent/60 bg-panel p-3 shadow-[0_20px_48px_rgba(0,0,0,0.36)] ${inlineResults ? 'mt-2 min-h-0 overscroll-contain' : 'absolute left-0 right-0 top-[calc(100%+0.5rem)] z-40 max-h-[420px]'}`}>
          {shortcuts.length > 0 ? <section aria-label={language === 'en' ? 'Site shortcuts' : '功能捷徑'} className="mb-2 grid gap-1 border-b border-line pb-2">
            <p className="px-2 text-[10px] tracking-widest text-accent">{language === 'en' ? 'Site shortcuts' : '功能捷徑'}</p>
            {shortcuts.map(({ href, title }) => <Link key={href} to={href} onClick={() => { setQuery(''); setIsFocused(false); onNavigate?.(); }} className="rounded border border-line px-3 py-2 text-sm text-white hover:border-accent focus:outline-none focus:ring-2 focus:ring-accent/50">{title[language]}</Link>)}
          </section> : null}
          {query.trim().length === 0 ? (
            <div data-testid="global-search-examples" className="px-2 py-2">
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">{t('search.examplesTitle')}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {searchExampleKeys.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setQuery(t(key))}
                    className="pixel-corners border border-line/70 bg-bg/45 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-accent/60 hover:bg-accent/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-accent/25"
                  >
                    {t(key)}
                  </button>
                ))}
              </div>
            </div>
          ) : query.trim().length < 2 ? (
            <p className="px-2 py-3 text-xs text-slate-400">{t('search.minChars')}</p>
          ) : loading ? (
            <p className="px-2 py-3 text-xs text-slate-400">{t('search.loading')}</p>
          ) : loadError ? (
            <div role="alert" className="space-y-3 px-2 py-3 text-xs text-slate-300">
              <p>{t('search.loadError')}</p>
              <button
                type="button"
                onClick={() => {
                  inputRef.current?.focus();
                  setLoading(true);
                  setRequestVersion((value) => value + 1);
                }}
                className="pixel-button"
              >
                {t('search.retry')}
              </button>
            </div>
          ) : groupedResults.length > 0 ? (
            <div className="space-y-3">
              {groupedResults.map((group) => (
                <section key={group.type}>
                  <p className="mb-1 px-2 text-[10px] uppercase tracking-[0.22em] text-slate-500">
                    {t(resultTypeLabelKeys[group.type])}
                  </p>
                  <div className="grid gap-1">
                    {group.results.map((result) =>
                      result.href ? (
                        <Link
                          key={`${result.type}-${result.id}`}
                          to={result.href}
                          onClick={() => {
                            setQuery('');
                            setIsFocused(false);
                            onNavigate?.();
                          }}
                          className="pixel-corners block border border-transparent px-3 py-2 transition hover:border-accent/45 hover:bg-accent/10 focus:outline-none focus:ring-2 focus:ring-accent/25"
                        >
                          <SearchResultContent result={result} />
                        </Link>
                      ) : (
                        <div
                          key={`${result.type}-${result.id}`}
                          className="pixel-corners border border-line/50 bg-bg/30 px-3 py-2"
                        >
                          <SearchResultContent result={result} note={t('search.detailDisabled')} />
                        </div>
                      ),
                    )}
                  </div>
                </section>
              ))}
            </div>
          ) : (
            shortcuts.length === 0 ? <p className="px-2 py-3 text-xs text-slate-400">{t('search.noResults')}</p> : null
          )}
          {query.trim().length >= 2 && !loading && !loadError ? <div className="flex flex-wrap gap-1 mt-2 border-t border-line pt-2">
            {[['/pledges',language==='en'?'Search pledges':'查政見'],['/legislative-work',language==='en'?'Search work':'查工作'],['/justice',language==='en'?'Search judicial':'查司法']].map(([path,label])=><Link key={path} to={path+'?q='+encodeURIComponent(query.trim())} onClick={()=>{setQuery('');setIsFocused(false);onNavigate?.()}} className="rounded border border-line px-2 py-1 text-xs text-accent">{label}</Link>)}
          </div>:null}
        </div>
      ) : null}
    </div>
  );
}

function SearchResultContent({ result, note }: { result: PublicSearchResult; note?: string }) {
  const theme = result.party ? partyTheme[toPartyThemeKey(result.party)] : null;

  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate font-display text-sm text-white">{result.title}</p>
        {result.party && theme ? (
          <span
            data-search-party-label
            className="theme-party-chip mt-1 inline-flex rounded-sm border px-1.5 py-0.5 text-[10px] font-medium"
            style={{
              borderColor: theme.accent,
              backgroundColor: `${theme.primary}38`,
              color: theme.accent,
              boxShadow: `inset 0 0 0 1px ${theme.primary}55`,
            }}
          >
            {result.party}
          </span>
        ) : null}
        <p className="mt-1 line-clamp-2 text-xs text-slate-400">{result.subtitle}</p>
      </div>
      <span className="shrink-0 text-[10px] uppercase tracking-[0.18em] text-accent">{note ?? result.label}</span>
    </div>
  );
}
