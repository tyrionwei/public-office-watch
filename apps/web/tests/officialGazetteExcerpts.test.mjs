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
