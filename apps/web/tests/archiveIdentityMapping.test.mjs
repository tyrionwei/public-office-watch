import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

// Public-release contracts. Provenance rebuild and identity-mutation audit use
// separately retained reviewed source inputs; never ship those private receipts
// merely to run CI. Public artifact pins fail closed until a new audit approves changes.
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const official=read('../src/data/mobileOfficialResults20261204.json');
const current=read('../src/data/archive-pledge-person-map.json');
const existing=read('../src/data/archive-pledge-existing-person-map.json');
const kinds=read('../src/data/archive-pledge-kinds.json');
const data=read('../src/release-data/platforms-20261206.json');
const valid=new Set(Object.entries(official).flatMap(([race,winners])=>winners.map(([number])=>race+':'+number)));
const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
function mapContract(map,expected,other={}) {
  assert.equal(Object.keys(map).length,expected);
  for(const [key,id] of Object.entries(map)){assert.ok(valid.has(key),key);assert.match(id,uuid);assert.ok(!Object.hasOwn(other,key),'ambiguous overlap '+key)}
}
test('public release retains audited official December 4 winner baseline and current identity artifact pin',()=>{
 assert.equal(valid.size,940);assert.equal(sha(official),'99fe96ecbefcaa4f59d628f05ee0c38cec2e22dac98489756b23879af2d49b5d');
 assert.equal(sha(current),'0deca7885326137cc9d7dab8e2dc976bb56f30b4f161431a5be7f29b16ed4164');mapContract(current,828);
});
test('public pledge kind and all county text shards reproduce from reviewed public data',()=>{
 assert.equal(sha(kinds),'d18f19b1de630c0cff6ed2bcd5d944a2aad93a2fda01b8ea17535bb4fbfd5f54');
 assert.equal(sha(data),'8985b025d1416419fccd92813a596fd805d881f27dda2a3a18e4583ccb37f58b');
 const generated={},counties=new Map();
 for(const [race,entries] of Object.entries(official)){
  const county=race.split('-')[1];
  if(!counties.has(county))counties.set(county,read('../public/gazettes/20261206/'+county+'.json'));
  for(const [ballot] of entries){const item=data[race]?.[String(ballot)];assert.ok(item,race+':'+ballot);if(item.kind!=='source')assert.deepEqual(counties.get(county)[race]?.[String(ballot)],item);generated[race+':'+ballot]=item.kind}
 }
 assert.deepEqual(generated,kinds);
});
test('all 940 released pledges satisfy runtime variant validation',async()=>{
 const {isReleaseGazette}=await import('../src/lib/officialResultGazettes.ts');assert.equal(Object.values(data).flatMap(Object.values).length,940);
 for(const [race,rows] of Object.entries(data))for(const [ballot,v] of Object.entries(rows))assert.ok(isReleaseGazette(v),race+':'+ballot);
 for(const invalid of [{kind:'summary'},{kind:'summary',items:[['bad']]},{kind:'sections',body:'a',spans:[[0,2]]},{kind:'text',body:1},null])assert.equal(isReleaseGazette(invalid),false);
});
test('public existing profile map is exact pinned, disjoint, and does not imply synced candidacy',()=>{
 assert.equal(sha(existing),'2ebfb4d19bf9895299d9771598b4019d4cada500cc2a4f9fefa735cf256cac22');mapContract(existing,76,current);
 const source=readFileSync(new URL('../src/pages/ArchivePledgesPage.tsx',import.meta.url),'utf8');
 assert.match(source,/currentCandidacySynced:Boolean\(personIds\[/);assert.match(source,/尚未連結 2026 參選紀錄/);
 assert.doesNotMatch(source,/from\s+['"][^'"]*property-index\.json/);
});
test('public map rejects malformed identifiers, unknown ballot keys and overlapping keys',()=>{
 const key=Object.keys(existing)[0],other=Object.keys(current)[0];const a=structuredClone(existing);a[key]='not-a-uuid';assert.throws(()=>mapContract(a,76,current));
 const b=structuredClone(existing);delete b[key];b['outside-race:1']=existing[key];assert.throws(()=>mapContract(b,76,current));
 const c=structuredClone(existing);delete c[key];c[other]=existing[key];assert.throws(()=>mapContract(c,76,current));
});
test('reviewed public historical links and explicit excluded ambiguities remain frozen',()=>{
 assert.equal(existing['2026-67000-councilor-5:6'],'0116ab79-0568-4a09-a737-39946750c464');
 assert.equal(existing['2026-10007-councilor-1:12'],'889c240b-2d04-4395-ab42-c0d3cbd2de50');
 assert.equal(existing['2026-63000-councilor-1:3'],'2b0ea853-ecff-4b90-8b73-ab4340729f8c');
 for(const key of ['2026-10010-councilor-2:7','2026-10010-councilor-4:2','2026-64000-councilor-8:6'])assert.equal(existing[key],undefined);
});
test('valid-looking UUID substitution changes audited release pin even when map shape passes',()=>{
 const altered=structuredClone(existing),key=Object.keys(altered)[0];altered[key]='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';mapContract(altered,76,current);assert.notEqual(sha(altered),sha(existing));
 const another=structuredClone(current),k=Object.keys(another)[0];another[k]='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';mapContract(another,828);assert.notEqual(sha(another),sha(current));
});
test('public same-election source-bound nominee links retain audited identifiers',()=>{
 assert.equal(existing['2026-67000-councilor-6:7'],'84fadbc2-0817-481b-9d07-da5bb738a32a');
 assert.equal(existing['2026-67000-councilor-8:11'],'72500c5a-2142-450f-8412-a5820318da3e');
});
