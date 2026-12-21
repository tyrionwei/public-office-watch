import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const day = /^2026-12-\d{2}$/u;
const clip = /^https:\/\/ivod\.ly\.gov\.tw\/Play\/Clip\/(?:1M|300K)\/\d+$/u;
const root = '../apps/web/public/legislative-profiles/v1/';
const canonical = name => name.normalize('NFKC').replace(/[\s·‧・.]/gu, '').replaceAll('鳯', '鳳').replaceAll('寳', '寶');
const profiles = read(root + 'index.json').map(id => {
  const p = read(root + id + '.json');
  assert.equal(p.personId, id);
  assert.equal(p.term, 11);
  return p;
});
assert.equal(profiles.length, 123);
assert.equal(new Set(profiles.map(p => p.personId)).size, 123);
const a = read('../data-sources/legislative/11-06-09.intake.json');
const b = read('../data-sources/legislative/11-06-10.intake.json');
const meetings = [
  { meeting:9, source:a.minutes, dates:a.dates, attendance:a.attendance, oral:a.oral, written:a.written, expected:[111,2,24,15], excluded:a.excludedClips.map(x=>Number(x.ivod.split('/').at(-1))) },
  { meeting:10, source:b.sourceMinutes, dates:b.days.map(d => d.date), attendance:b.sittingAttendance,
    oral:b.days.flatMap(d => d.oral.map(x => ({ ...x, date:d.date, minutesPage:b.questionSources.page }))),
    written:b.days.flatMap(d => d.written.map(([name,group])=>({ name, group, date:d.date, minutesPage:b.questionSources.page }))),
    expected:[108,5,19,8], excluded:Object.values(b.excludedClipIds).flat() },
];
const people = {};
const summaries = [];
const allClips = new Set();
for (const {meeting,source,dates,attendance,oral,written,expected,excluded} of meetings) {
  assert.equal(source, 'https://ppg.ly.gov.tw/ppg/SittingYuanInfo/download/agendarec1/02/pdf/11/06/' + String(meeting).padStart(2,'0') + 'LCEWC03_1106' + String(meeting).padStart(2,'0') + '.pdf');
  assert(dates.length===2 && dates.every(d=>day.test(d)) && dates[0] < dates[1]);
  assert.equal(attendance.page, 1);
  assert.deepEqual([attendance.present.length,attendance.leave.length,oral.length,written.length],expected);
  const eligible = profiles.filter(p => p.tenure.start <= dates[0] && (!p.tenure.end || dates[1] < p.tenure.end));
  assert.equal(eligible.length,113);
  const byName = new Map(eligible.map(p=>[canonical(p.name),p.personId]));
  assert.equal(byName.size,113);
  // This is the full roster as of both sitting dates, not today's roster.
  // A change of tenure between days would require manual handling.
  assert(!profiles.some(p => [p.tenure.start,p.tenure.end].some(d=>d && d>dates[0] && d<=dates[1])));
  const seen = new Set();
  const lookup = name => {
    const exact = canonical(name);
    const key = exact === '伍麗華' ? canonical('伍麗華Saidhai Tahovecahe')
      : exact === '鄭天財' ? canonical('鄭天財 Sra Kacaw') : exact;
    const id = byName.get(key);
    assert(id, 'No unambiguous in-term POW ID: '+meeting+' '+name);
    return id;
  };
  for (const [status,names] of [['present',attendance.present],['leave',attendance.leave]]) for (const name of names) {
    const id = lookup(name);
    assert(!seen.has(id), 'Duplicate or mixed-status attendance: '+meeting+' '+name);seen.add(id);
    const person = people[id] ??= { attendance:[], oral:[], written:[] };
    person.attendance.push([meeting,status]);
  }
  assert.equal(seen.size,eligible.length);
  for (const [category,rows] of [['oral',oral],['written',written]]) {
    const dedupe = new Set();
    for (const row of rows) {
      const id = lookup(row.name);
      assert(seen.has(id) && dates.includes(row.date) && Number.isSafeInteger(row.minutesPage) && row.minutesPage > 0);
      const key = [id,row.date,row.group??'',row.ivod??''].join('|');
      assert(!dedupe.has(key), 'Duplicate '+category+' '+meeting+' '+key);dedupe.add(key);
      if (category==='oral') {
        assert(clip.test(row.ivod), 'Not a direct official IVOD clip');
        assert(!excluded.includes(Number(row.ivod.split('/').at(-1))) && !allClips.has(row.ivod), 'Excluded or duplicate clip');
        allClips.add(row.ivod);
        people[id].oral.push([meeting,row.date,row.minutesPage,row.ivod]);
      } else {
        people[id].written.push([meeting,row.date,row.minutesPage,row.group??'']);
      }
    }
  }
  summaries.push({meeting,source,dates,counts:expected});
}
assert.equal(Object.keys(people).length,113);
assert(Object.values(people).every(p=>p.attendance.length===2));
const sorted = Object.fromEntries(Object.entries(people).sort(([a],[b])=>a.localeCompare(b)));
const content = JSON.stringify({meetings:summaries,people:sorted})+'\n';
const output = new URL('../apps/web/src/data/legislativePlenary09to10.json',import.meta.url);
if (process.argv.includes('--check')) assert.equal(readFileSync(output,'utf8'),content,'Stale generated plenary supplement');
else writeFileSync(output,content);
console.log(JSON.stringify({people:Object.keys(people).length,meetings:summaries.map(s=>[s.meeting,...s.counts]),clips:allClips.size}));
