import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
const base=new URL('../apps/web/public/legislative-profiles/v1/',import.meta.url);
const read=n=>JSON.parse(fs.readFileSync(new URL(n,base)));
const profiles=read('index.json').map(id=>read(id+'.json'));
const expected=[
 ['周弘憲',59,53,0],['許舒翔',112,0,0],['邱文彥',112,0,0],['鄧家基',112,0,0],['王秀紅',112,0,0],['呂秋慧',111,1,0],['柯麗鈴',51,57,4],['黃東益',112,0,0],['伊萬．納威 Iwan Nawi',104,8,0],
 ['張文貞',51,62,0],['姚立明',51,62,0],['何賴傑',51,62,0],['陳運財',51,62,0],['王碧芳',51,62,0],['廖福特',51,62,0],['劉靜怡',8,105,0],
 ['李鎂',52,61,0],['陳志民',113,0,0],['洪財隆',51,62,0],['林慶堂',113,0,0],['蔡秋明',51,59,0],['蘇素娥',51,59,0],['蕭文生',51,59,0],['鄭純惠',51,59,0],['林麗瑩',51,59,0],['陳慈陽',26,82,2],['詹鎮榮',26,81,3],
];
test('每位提名人逐人同意、不同意、無效票和原議事錄一致，不以黨籍推算',()=>{
 const events=new Map();
 for(const p of profiles)for(const n of [2,3])for(const v of p.sessions[n]?.consentVotes??[]){
  assert.match(v.source,/^https:\/\/ppg\.ly\.gov\.tw\/.+\.pdf#page=\d+$/);
  assert(p.tenure.start<=v.date&&(!p.tenure.end||v.date<p.tenure.end));
  const name=v.title.split('｜').at(-1);const m=events.get(name)??new Map();assert(!m.has(p.personId));m.set(p.personId,v.choice);events.set(name,m);
 }
 assert.equal(events.size,27);
 for(const [nm,...counts] of expected){const records=[...events.get(nm).values()];assert.deepEqual(['consent','reject','invalid'].map(ch=>records.filter(c=>c===ch).length),counts,nm);}
});
test('第1–6期來源/涵蓋範圍及去重人次；進行中的會期不可宣告全期',()=>{
 const nums=[0,20,7,5,11,27], people=[0,2251,770,552,1229,2970];
 for (let n=1;n<=6;n++){let received=0; const applicable=profiles.flatMap(p=>p.sessions[n]?[p.sessions[n]]:[]);for(const s of applicable){assert.equal(s.consentCoverage.nominees,nums[n-1]);assert.equal(s.consentCoverage.unit,'nominee');assert.equal(s.consentCoverage.status,'reviewed');assert.equal(s.consentCoverage.throughMeeting,n===6?8:undefined);
 assert(s.eligible.consentVotes<=nums[n-1]&&s.eligible.consentVotes>=s.consentVotes.length);received+=s.consentVotes.length;}assert.equal(received,people[n-1]);}
});
test('2024-12 交接以任期切分，並保留同人對各提名人不同選擇',()=>{
 const former=profiles.find(p=>p.name==='洪申翰'),next=profiles.find(p=>p.name==='王義川');assert(former&&next);assert.equal(former.sessions[2].eligible.consentVotes,0);assert.equal(next.sessions[2].eligible.consentVotes,20);
 const w=profiles.find(p=>p.name==='王定宇').sessions[3].consentVotes;assert.equal(w.find(v=>v.title.endsWith('｜陳慈陽')).choice,'invalid');assert.equal(w.find(v=>v.title.endsWith('｜蔡秋明')).choice,'consent');
});
test('第4、5期五場同意權逐案對齊原件，無效票不套到同張票的其他提名人',()=>{
 const counts=new Map(), invalid=new Map();
 for(const p of profiles)for(const n of [4,5])for(const v of p.sessions[n]?.consentVotes??[]){
  assert.match(v.source,/^https:\/\/ppg\.ly\.gov\.tw\/.+\.pdf#page=\d+$/);
  assert(p.tenure.start<=v.date&&(!p.tenure.end||v.date<p.tenure.end));
  const [office,nominee]=v.title.split('｜');
  assert(office&&nominee);
  if(v.date==='2026-03-13')assert.equal(office,'中央選舉委員會');
  const key=v.date+'｜'+nominee;
  const m=counts.get(key)??new Map();
  assert(!m.has(p.personId));
  m.set(p.personId,v.choice);counts.set(key,m);
  if(v.choice==='invalid'&&v.date!=='2026-03-13')invalid.set(key,p.name);
 }
 const expected=[
  ['2025-09-30','陳瑞敏',112,0,0],
  ...['蔣榮先','程明修','黃葳威','羅慧雯'].map(n=>['2025-11-07',n,50,60,0]),
  ...['游盈隆','李禮仲','蘇嘉宏','蘇子喬'].map(n=>['2026-03-13',n,112,0,0]),
  ['2026-03-13','胡博硯',51,9,52],['2026-03-13','黃文玲',51,8,53],['2026-03-13','陳宗義',51,9,52],
  ['2026-05-05','徐錫祥',50,61,1],
  ['2026-07-03','沈淑妃',50,60,1],['2026-07-03','蔡維哲',50,61,0],['2026-07-03','黃謀信',50,61,0],
 ];
 assert.equal(counts.size,expected.length);
 for(const [day,name,...want] of expected){
  const key=day+'｜'+name;
  const choices=[...(counts.get(key)??new Map()).values()];
  assert.deepEqual(['consent','reject','invalid'].map(ch=>choices.filter(c=>c===ch).length),want,key);
 }
 assert.deepEqual([...invalid].sort(),[['2026-05-05｜徐錫祥','王鴻薇'],['2026-07-03｜沈淑妃','盧縣一']]);
});
