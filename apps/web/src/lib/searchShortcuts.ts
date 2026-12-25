const shortcuts = [
  {href:'/pledges',title:{'zh-TW':'政見追蹤',en:'Campaign pledges'},terms:['政見','政見追蹤','比較政見','履約','pledges']},
  {href:'/legislative-work',title:{'zh-TW':'公職工作紀錄',en:'Public office work'},terms:['工作紀錄','立委工作','公職工作紀錄','出席率','表決率','legislative work']},
  {href:'/justice',title:{'zh-TW':'司法紀錄',en:'Judicial records'},terms:['司法紀錄','犯罪紀錄','裁判書','judicial records']},
  {href:'/elections/explore',title:{'zh-TW':'我的選區',en:'My electoral area'},terms:['我的選區','投開票所','my area']},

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
