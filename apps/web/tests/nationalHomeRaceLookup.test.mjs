import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migrations = new URL('../../../supabase/migrations/', import.meta.url);
const read = name => readFileSync(new URL(name, migrations), 'utf8').replaceAll('\r\n', '\n');
const baseline = read('20260906140100_home_candidate_office_titles.sql');
const optimized = read('20261206200500_split_national_home_race_lookup.sql');
const before = optimized.split('$old$')[1];
const after = optimized.split('$new$')[1];

test('national home RPC changes only one lookup and preserves the current function', () => {
  const start = baseline.indexOf('national_race_candidates AS MATERIALIZED');
  const end = baseline.indexOf('national_race_ids AS MATERIALIZED');
  assert.ok(start >= 0 && end > start);
  assert.equal(before, baseline.slice(start, end));
  assert.match(optimized, /pg_get_functiondef\('published\.home_page_for\(text\)'::regprocedure\)/u);
  assert.match(optimized, /\/ length\(old_fragment\) <> 1/u);
  assert.match(optimized, /EXECUTE replace\(definition, old_fragment, new_fragment\);/u);
  assert.doesNotMatch(optimized, /\b(DROP|GRANT|REVOKE|ALTER)\b/iu);
  assert.doesNotMatch(after, /candidate_facts|candidate_people|\bLIMIT\b/u);
});

test('national home lookup deduplicates overlap and keeps visibility, status and scope guards', () => {
  assert.match(after, /is_public = TRUE AND name IN/u);
  assert.match(after, /race\.region_id IS NULL OR EXISTS/u);
  assert.match(after, /region\.id = race\.region_id AND region\.is_public = TRUE/u);
  assert.match(after, /FROM national_regions region\s+JOIN public\.races race ON race\.region_id = region\.id/u);
  assert.match(after, /\bUNION\s+SELECT\b/u);
  assert.doesNotMatch(after, /\bUNION ALL\b/u);
  for (const guard of [/NOT EXISTS \(SELECT 1 FROM selected_region\)/gu, /race\.is_public = TRUE/gu,
    /race\.status IN \('announced','upcoming','registration_open','candidates_announced','voting'\)/gu]) {
    assert.equal([...after.matchAll(guard)].length, 2);
  }
});
