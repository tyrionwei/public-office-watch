import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildLegislativeTimeline } from '../src/lib/legislativeTimeline.ts';
import { pilotEvidence, pilotPersonId } from '../src/data/legislativePledgePilot.ts';
import type { LegislativeProfile } from '../src/components/LegislativeWorkPanel.tsx';

const profile: LegislativeProfile = JSON.parse(readFileSync(new URL('../public/legislative-profiles/v1/' + pilotPersonId + '.json', import.meta.url), 'utf8'));

test('actual profile keeps all recorded sittings, votes and questions without requiring a pledge match', () => {
  const rows = buildLegislativeTimeline(profile);
  for (const kind of ['attendance', 'votes', 'consentVotes', 'written'] as const) {
    const n = Object.values(profile.sessions).reduce((count, session) => count + session[kind].length, 0);
    assert.equal(rows.filter(row => row.kind === kind).length, n);
    assert(rows.some(row => row.kind === kind && !row.evidence));
  }
  assert.equal(rows.filter(row => row.kind === 'preparatory').length, profile.preparatory?.length ?? 0);
  assert.equal(rows.filter(row => row.evidence).length, pilotEvidence.length);
  assert.equal(rows.filter(row => row.kind === 'proposal').length, 2);
  assert.equal(rows.filter(row => row.kind === 'context').length, 2);
  const oral = rows.filter(row => row.evidence?.id === 'ivod-164477');
  assert.equal(oral.length, 1);
  assert.equal(oral[0].title, '院會口頭質詢');
  assert.match(oral[0].video ?? '', /Demand\/Speech\/164477$/);
  assert.equal(rows.filter(row => row.kind === 'oral').length, Object.values(profile.sessions).reduce((n, session) => n + session.oral.length, 0));
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  const dated = rows.flatMap(row => row.dates.at(-1) ?? []);
  assert.deepEqual(dated, [...dated].sort().reverse());
});

test('attach evidence to the exact IVOD row once without treating background as the legislator’s action', () => {
  const exactClip = 'https://ivod.ly.gov.tw/Play/Clip/1M/164477';
  const example = structuredClone(profile);
  example.sessions['4'].oral = [
    { title: '同一天其他紀錄', date: '2025-10-21', source: exactClip, video: 'https://ivod.ly.gov.tw/Play/Clip/1M/1' },
    { title: '正式質詢紀錄', date: '2025-10-21', source: exactClip, video: exactClip },
  ];
  const rows = buildLegislativeTimeline(example);
  assert.equal(rows.filter(row => row.video === exactClip).length, 1);
  assert.equal(rows.find(row => row.video === exactClip)?.evidence?.id, 'ivod-164477');
  assert.equal(rows.find(row => row.title === '同一天其他紀錄')?.evidence, undefined);
  assert(rows.filter(row => row.kind === 'context').every(row => row.evidence?.role.includes('非本人行動')));
  assert(!buildLegislativeTimeline({ ...profile, personId: 'not-the-same-person' }).some(row => row.evidence));
});
