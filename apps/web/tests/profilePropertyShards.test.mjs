import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProfilePropertyShards } from '../build/profilePropertyShards.ts';

const read = (file) => JSON.parse(readFileSync(new URL('../src/release-data/' + file, import.meta.url), 'utf8'));
const entries = read('property-index.json');
const summaries = read('property-categories.json');

test('profile shards reconstruct every linked filing, retaining missing summaries as source-only', () => {
  const { people, shards } = buildProfilePropertyShards(entries, summaries);
  const original = entries.filter((entry) => entry.personId);
  assert.equal(people.size, new Set(original.map((entry) => entry.personId)).size);
  assert.equal(people.has('ffffffff-ffff-ffff-ffff-ffffffffffff'), false);
  assert.equal(people.has('__proto__'), false);
  const summariesById = new Map(summaries.map((summary) => [summary.id, summary]));
  for (const [personId, bucket] of people) {
    const expected = original.filter((entry) => entry.personId === personId);
    const shard = shards.get(bucket);
    assert.deepEqual(shard.entries.filter((entry) => entry.personId === personId), expected);
    const ids = new Set(expected.map((entry) => entry.id));
    assert.deepEqual(shard.summaries.filter((summary) => ids.has(summary.id)),
      expected.flatMap((entry) => summariesById.get(entry.id) ?? []));
  }
  assert.equal([...shards.values()].reduce((sum, shard) => sum + shard.entries.length, 0), original.length);
  assert.ok(shards.size <= 64);
  assert.ok(Math.max(...[...shards.values()].map((shard) => shard.entries.length)) < original.length / 10);
});

test('multiple filings for the same person stay in the same shard without merging names', () => {
  const personId = 'aa000000-0000-0000-0000-000000000000';
  const first = { id: 'older', personId, name: 'Same name' };
  const second = { id: 'newer', personId, name: 'New name' };
  const unlinked = { id: 'unlinked', personId: null, name: first.name };
  const { people, shards } = buildProfilePropertyShards([first, second, unlinked], [{ id: second.id }]);
  assert.deepEqual(shards.get(people.get(personId)), { entries: [first, second], summaries: [{ id: second.id }] });
});
