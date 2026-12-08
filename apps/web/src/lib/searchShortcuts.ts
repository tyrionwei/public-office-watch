const shortcuts = [
  { href: '/elections/2026-results', title: { 'zh-TW': '2026 選舉結果與公報', en: '2026 election results and gazettes' },
    terms: ['選舉結果', '2026選舉結果', '當選名單', '公報政見', 'election results', '2026 election results', 'gazettes'] },
  { href: '/asset-disclosures', title: { 'zh-TW': '候選人財產申報', en: 'Candidate asset disclosures' },
    terms: ['財產申報', '候選人財產申報', '候選人財產', 'asset disclosures', 'candidate asset disclosures'] },
] as const;

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export function featureShortcuts(query: string, assetsEnabled: boolean) {
  const term = normalize(query);
  return shortcuts.filter(item => (assetsEnabled || item.href !== '/asset-disclosures')
    && (!term || item.terms.some(word => normalize(word) === term)));
}
