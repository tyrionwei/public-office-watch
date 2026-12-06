import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const read = rel => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
test('release gazettes cover exactly the scoped result keys and contain no internal review metadata', () => {
  const results = read('../src/data/mobileOfficialResults20261204.json');
  const platforms = read('../src/release-data/platforms-20261206.json');
  assert.deepEqual(Object.keys(results).sort(), Object.keys(platforms).sort());
  assert.equal(results['2026-10015-mayor'], undefined);
  assert.ok(results['2026-10015-councilor-1']);
  const counts = {};
  for (const [id, rows] of Object.entries(results)) {
    assert.deepEqual(rows.map(([ballot]) => Number(ballot)).sort((a,b) => a-b), Object.keys(platforms[id]).map(Number).sort((a,b) => a-b));
    for (const [ballot, name, source, page, votes] of rows) {
      const row = platforms[id][ballot];
      assert.ok(name && page > 0 && votes >= 0 && new URL(source).hostname.endsWith('.cec.gov.tw'));
      counts[row.kind] = (counts[row.kind] ?? 0) + 1;
      const keys = { source: ['kind'], text: ['body','kind'], sections: ['body','kind','spans'], summary: ['items','kind'] };
      assert.deepEqual(Object.keys(row).sort(), keys[row.kind]);
      if (row.kind === 'sections') {
        assert.ok(row.spans.length && row.body);
        assert.ok(row.spans.every(([a,b], i) => a >= 0 && b > a && b <= row.body.length && (i === 0 || a > row.spans[i-1][0])));
      }
    }
  }
  assert.deepEqual(counts, { sections: 728, text: 68, source: 143, summary: 1 });
});
