import { Link } from 'react-router-dom';
import { taipeiElectionDate } from '../lib/electionTiming';
import { useI18n } from '../i18n';
import { generalElectionPreviewYear } from '../lib/generalElection';

export function NextGeneralElectionPreview({ variant = 'card' }: { variant?: 'card' | 'spotlight' }) {
  const { language } = useI18n();
  const en = language === 'en';
  const spotlight = variant === 'spotlight';
  if (Number(taipeiElectionDate().slice(0, 4)) > generalElectionPreviewYear) return null;
  return (
    <section data-general-election-preview className={spotlight ? 'max-w-xl' : 'pixel-corners border border-accent/40 bg-panel p-4'}>
      <p className="text-xs tracking-[0.14em] text-cyan-200">{en ? 'National election preview' : '全國選舉預告'}</p>
      <h2 className="mt-2 font-display text-2xl text-white">{en ? `${generalElectionPreviewYear} general election` : `${generalElectionPreviewYear} 全國大選`}</h2>
      <p className="mt-2 text-sm text-slate-200">{en ? 'Presidential and legislative elections. The voting date has not been announced.' : '總統與立委選舉，投票日待中選會公告。'}</p>
      <Link to="/elections/2026-results" className="mt-3 inline-flex min-h-10 items-center text-sm text-cyan-200 underline underline-offset-4">
        {en ? 'Browse the 2026 local election results' : '查看 2026 地方選舉結果'}
      </Link>
    </section>
  );
}
