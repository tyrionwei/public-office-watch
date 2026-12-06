import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { splitReviewedGazette } from '../src/lib/splitReviewedGazette.ts';

const data = JSON.parse(readFileSync(new URL('../src/release-data/platforms-20261206.json', import.meta.url), 'utf8'));

test('keeps a preface, intervening note and trailing note distinct and in source order', () => {
  const body = 'leadONE gapTWOtail';
  assert.deepEqual(splitReviewedGazette(body, [[4, 7], [11, 14]]), [
    { kind: 'preface', start: 0, text: 'lead' },
    { kind: 'section', start: 4, text: 'ONE' },
    { kind: 'note', start: 7, text: ' gap' },
    { kind: 'section', start: 11, text: 'TWO' },
    { kind: 'note', start: 14, text: 'tail' },
  ]);
});

test('fails closed to full text for missing, overlapping or invalid ranges', () => {
  for (const spans of [[], [[0, 2], [1, 3]], [[0, 7]], [[1, 1]], [[0.5, 2]]]) {
    assert.equal(splitReviewedGazette('abcdef', spans), null);
  }
});

test('official gazettes keep Liu QR notes and Huang education outside the final policy', () => {
  const cases = [
    ['2026-10007-councilor-5', 5, /LINE/],
    ['2026-10014-councilor-1', 2, /\u5316\u5de5\u78a9\u58eb/u],
  ];
  for (const [district, ballot, note] of cases) {
    const { body, spans } = data[district][ballot];
    const parts = splitReviewedGazette(body, spans);
    const finalPolicy = parts.filter(part => part.kind === 'section').at(-1);
    assert.doesNotMatch(finalPolicy.text, note);
    assert.equal(parts.at(-1).kind, 'note');
    assert.match(parts.at(-1).text, note);
  }
});

test('all 728 reviewed records retain byte-equivalent text and exact policy slices', () => {
  let count = 0;
  for (const district of Object.values(data)) {
    for (const row of Object.values(district)) {
      if (row.kind !== 'sections') continue;
      count += 1;
      const parts = splitReviewedGazette(row.body, row.spans);
      assert.ok(parts);
      assert.equal(parts.map(part => part.text).join(''), row.body);
      assert.deepEqual(parts.filter(part => part.kind === 'section').map(part => part.text),
        row.spans.map(([start, end]) => row.body.slice(start, end)));
    }
  }
  assert.equal(count, 728);
});

test('follow-up language scan keeps real measures while demoting campaign furniture', () => {
  const partsFor = (race, number) => { const {body,spans} = data[race][number]; return splitReviewedGazette(body,spans); };
  const sections = parts => parts.filter(p => p.kind === 'section').map(p => p.text).join('\n');
  const notes = parts => parts.filter(p => p.kind !== 'section').map(p => p.text).join('\n');
  const cases = [
    ['2026-10018-councilor-5', 1, /更多資訊請搜尋臉書粉專或官網/u],
    ['2026-10018-councilor-4', 1, /懇請支持/u],
    ['2026-68000-councilor-7', 2, /懇請支持/u]
  ];
  for(const [race,number,excluded] of cases){
    const parts = partsFor(race,number);
    assert.match(notes(parts),excluded);
    assert.doesNotMatch(sections(parts),excluded);
  }
  assert.ok(Object.values(data).flatMap(Object.values).some(x =>
    x.kind === 'sections' && sections(splitReviewedGazette(x.body,x.spans)).includes('食材履歷 QR Code')));
  assert.ok(Object.values(data).flatMap(Object.values).some(x =>
    x.kind === 'sections' && /低劑量斷層掃描/u.test(sections(splitReviewedGazette(x.body,x.spans)))));
});

test('keeps the 11 reviewed campaign passages in the full gazette but not in policy sections', () => {
  const campaignSpans = [["2026-10002-councilor-1",4,0,16],["2026-10002-councilor-4",3,0,14],["2026-10005-councilor-5",7,0,17],["2026-64000-councilor-11",3,359,368],["2026-10017-councilor-5",9,297,356],["2026-10009-councilor-2",7,0,10],["2026-65000-councilor-6",4,510,519],["2026-10007-councilor-2",8,703,712],["2026-10018-councilor-5",6,117,137],["2026-10014-councilor-2",1,0,35],["2026-10008-councilor-4",5,0,9]];
  for (const [district, ballot, start, end] of campaignSpans) {
    const { body, spans } = data[district][ballot];
    const parts = splitReviewedGazette(body, spans);
    const label = district + ':' + ballot;
    assert.ok(body.slice(start, end).trim(), label);
    assert.ok(parts.some(part => part.kind !== 'section' &&
      part.start <= start && part.start + part.text.length >= end), label);
    assert.equal(parts.map(part => part.text).join(''), body, label);
  }
});
