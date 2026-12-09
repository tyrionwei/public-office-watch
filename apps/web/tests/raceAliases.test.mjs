import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker/sites-static.js';
import { canonicalRaceId } from '../src/data/raceAliases.mjs';

const reviewedPairs = [
  ['1c6564c7-cef2-49ce-8594-e54014cb6084', '41bdb8ee-0dc9-4d01-a081-bef1d164630b'],
  ['50eaec58-4a8b-48b8-9f9e-83137e41c067', 'd1e169bc-fd46-4869-8f8d-3ef3360ae2f0'],
];

test('both reviewed legacy race URLs redirect to the populated page, retaining queries', async () => {
  for (const [oldId, target] of reviewedPairs) {
    assert.equal(canonicalRaceId(target), target);
    assert.equal(canonicalRaceId(oldId), target);
    for (const method of ['GET', 'HEAD']) {
      const r = await worker.fetch(new Request('https://pow4vote.org/elections/races/' + oldId + '?candidate=2', { method }), {});
      assert.equal(r.status, 308);
      assert.equal(r.headers.get('Location'), '/elections/races/' + target + '?candidate=2');
    }
  }
  assert.equal(canonicalRaceId('unreviewed-race'), 'unreviewed-race');
});
