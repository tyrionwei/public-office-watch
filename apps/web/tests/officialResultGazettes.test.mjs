import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { featureShortcuts } from '../src/lib/searchShortcuts.ts';

const json = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));

test('all reviewed readable gazettes survive sharding exactly; source-only rows stay links', async () => {
  const index = await json('../src/release-data/gazette-index-20261206.json');
  const original = await json('../src/release-data/platforms-20261206.json');
  const countyNames = await readdir(new URL('../public/gazettes/20261206/', import.meta.url));
  assert.equal(countyNames.length, 22);
  const sharded = {};
  for (const file of countyNames) {
    assert.match(file, /^\d{5}\.json$/);
    const rows = await json('../public/gazettes/20261206/' + file);
    for (const [race, gazettes] of Object.entries(rows)) {
      assert.ok(race.startsWith('2026-' + file.slice(0, 5) + '-'));
      assert.ok(!Object.hasOwn(sharded, race));
      sharded[race] = gazettes;
    }
  }
  assert.equal(Object.keys(index.labels).length, 243);
  const expected = Object.fromEntries(Object.entries(original).map(([race, ballots]) => [
    race, Object.fromEntries(Object.entries(ballots).filter(([, gazette]) => gazette.kind !== 'source')),
  ]).filter(([, ballots]) => Object.keys(ballots).length > 0));
  assert.deepEqual(sharded, expected);
  assert.deepEqual(index.available, Object.fromEntries(Object.entries(expected).map(([race, ballots]) => [race, Object.keys(ballots).map(Number)])));
});

test('search shortcuts match feature terms and respect the property feature flag', () => {
  assert.deepEqual(featureShortcuts('財產申報', false), []);
  assert.equal(featureShortcuts('財產申報', true)[0]?.href, '/asset-disclosures');
  assert.equal(featureShortcuts('  ２０２６ Election Results ', true)[0]?.href, '/elections/2026-results');
  assert.deepEqual(featureShortcuts('黃仁', true), []);
});
