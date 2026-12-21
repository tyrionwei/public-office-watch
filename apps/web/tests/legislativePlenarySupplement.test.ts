import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { applyLegislativePlenarySupplement } from '../src/lib/legislativePlenarySupplement.ts';
import type { LegislativeProfile } from '../src/components/LegislativeWorkPanel';

const dir = new URL('../public/legislative-profiles/v1/', import.meta.url);
const read = (file:string) => JSON.parse(readFileSync(new URL(file,dir),'utf8'));
const baseline: LegislativeProfile[] = read('index.json').map((id:string) => read(id+'.json'));
const changed = baseline.map(applyLegislativePlenarySupplement);
test('both sitting rosters join to 113 in-term identities without doubling the cross-day denominator', () => {
  assert.equal(changed.filter(p=>p.attendanceThroughSitting===10).length,113);
  for (const [idx,p] of changed.entries()) {
    const old = baseline[idx];
    const s = p.sessions['6'];
    if (p.attendanceThroughSitting !== 10) {
      assert.equal(p,old);
      continue;
    }
    assert.equal(s.eligible?.attendance,10);
    assert.equal(s.eligible?.votes,old.sessions['6'].eligible?.votes);
    assert.equal(s.eligible?.consentVotes,old.sessions['6'].eligible?.consentVotes);
    assert.equal(s.votes,old.sessions['6'].votes);
    assert.equal(applyLegislativePlenarySupplement(p),p);
  }
  for (const [meeting,present,leave,oral,written] of [[9,111,2,24,15],[10,108,5,19,8]]) {
    const sessions = changed.flatMap(p=>p.sessions['6']?[p.sessions['6']]:[]);
    const attendance = sessions.flatMap(s=>s.attendance.filter(r=>r.meeting===meeting));
    assert.equal(attendance.filter(r=>r.status==='present').length,present);
    assert.equal(attendance.filter(r=>r.status==='leave').length,leave);
    assert(attendance.every(r=>r.dates?.length===2 && r.date===undefined));
    assert.equal(sessions.flatMap(s=>s.oral.filter(r=>r.meeting===meeting)).length,oral);
    assert.equal(sessions.flatMap(s=>s.written.filter(r=>r.meeting===meeting && r.status==='registered_only')).length,written);
  }
});
test('Chen Ting-fei retains written registration and leave independently', () => {
  const p = changed.find(p=>p.name==='陳亭妃')!;
  const s = p.sessions['6'];
  assert.equal(s.attendance.find(r=>r.meeting===10)?.status,'leave');
  const w = s.written.find(r=>r.meeting===10);
  assert.equal(w?.status,'registered_only');
  assert.equal(w?.reply,undefined);
  assert.equal(s.oral.some(r=>r.meeting===10),false);
});
test('an incorrect tenure or unknown baseline cannot gain a denominator', () => {
  const p = baseline.find(p=>p.name==='陳亭妃')!;
  const wrongTenure = { ...p, tenure: { ...p.tenure, end:'2026-12-15' } };
  assert.equal(applyLegislativePlenarySupplement(wrongTenure),wrongTenure);
  const unknown = { ...p, sessions:{ ...p.sessions, '6':{...p.sessions['6'],eligible:undefined} } };
  assert.equal(applyLegislativePlenarySupplement(unknown),unknown);
});

test('generated person supplement matches the reviewed public-source intake', () => {
  const script = fileURLToPath(new URL('../../../scripts/build-plenary-09-10-supplement.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--check']);
});
