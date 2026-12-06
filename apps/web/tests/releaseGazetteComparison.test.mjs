import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildReleaseGazetteRaceChunks } from '../build/releaseGazetteRaceChunks.ts';
import { ballotMappings2026 } from '../src/data/ballotMappings2026.ts';
import { observeComparisonSources, releaseGazetteForComparison } from '../src/lib/releaseGazetteComparison.ts';
import { splitReviewedGazette } from '../src/lib/splitReviewedGazette.ts';

const read = rel => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const results = read('../src/data/mobileOfficialResults20261204.json');
const gazettes = read('../src/release-data/platforms-20261206.json');
const raceKey = '2026-10018-councilor-2';
const raceId = '518646f6-4081-4e77-92a4-cfbd998df050';
const personId = '681f6e05-5741-4910-bb0f-e21d6d3d7954';
const candidate = { candidate_id: '4e69bff2-5e7f-4bbe-8d95-2b7384d90eb8', person_id: personId,
  race_id: raceId, election_id: '6d807b31-ddb1-4ff4-9786-fc1388d298ae', election_year: 2026,
  candidate_no: '3', person_name: '李玫' };
const profile = { person: { person_id: personId }, candidate_records: [candidate] };
const entries = results[raceKey].map(([ballot, name, url]) => ({ ballot, name, url, gazette: gazettes[raceKey][ballot] }));
const race = { raceId, entries };

test('every release race maps to a distinct existing election race ID', () => {
  const mapped = Object.keys(results).map(key => ballotMappings2026.find(row => row.id === key)?.raceId);
  assert.equal(mapped.length, 242);
  const chunks = buildReleaseGazetteRaceChunks(results, gazettes);
  assert.equal(chunks.size, 242);
  assert.equal(chunks.get(raceKey).length, 4);
  assert.equal([...chunks.values()].flat().length, 940);
  assert.equal(chunks.has('2026-10015-mayor'), false);
  assert.throws(() => buildReleaseGazetteRaceChunks(results, { ...gazettes, [raceKey]: {} }));
  assert.ok(mapped.every(Boolean));
  assert.equal(new Set(mapped).size, mapped.length);
  assert.equal(ballotMappings2026.find(row => row.id === raceKey).raceId, raceId);
});

test('Li Mei comparison and image use substantive gazette text with the gazette page, not proclamation page', () => {
  const selected = releaseGazetteForComparison(race, candidate, profile);
  assert.equal(selected.kind, 'sections');
  assert.match(selected.sourceUrl, /#page=1$/u);
  assert.equal(selected.excerpt, '•爭取南區公托臨托');
  const row = gazettes[raceKey][3];
  const captions = /全齡照顧・溫暖守護・宜居南區|交給李玫沒問題|粉絲專頁/u;
  const segments = splitReviewedGazette(row.body, row.spans);
  assert.equal(segments.map(part => part.text).join(''), row.body);
  assert.equal(selected.text, row.body);
  assert.match(selected.text, captions);
  assert.doesNotMatch(selected.items.join(''), captions);
});

test('never joins a bulletin without exact race, ballot, candidate and person IDs plus confirmed name', () => {
  for (const patch of [{ race_id: 'no' }, { election_year: 2022 }, { candidate_no: '4' },
    { candidate_no: '3x' }, { person_name: '同號不同人' }, { election_id: 'no' },
    { person_id: null }, { person_id: 'no' }, { candidate_id: 'no' }]) {
    assert.equal(releaseGazetteForComparison(race, { ...candidate, ...patch }, profile), null);
  }
  assert.equal(releaseGazetteForComparison(race, candidate), null);
  assert.equal(releaseGazetteForComparison(race, candidate, { ...profile, candidate_records: [candidate, candidate] }), null);
  assert.equal(releaseGazetteForComparison({ ...race, entries: [...entries, entries.find(x => x.ballot === 3)] }, candidate, profile), null);
});

test('source-only, full text and reviewed summary keep their distinct scope', () => {
  for (const gazette of [{ kind: 'source' }, { kind: 'text', body: '整段' }, { kind: 'summary', items: [['標題', '摘要']] }]) {
    const result = releaseGazetteForComparison({ ...race, entries: entries.map(entry => ({ ...entry, gazette })) }, candidate, profile);
    assert.equal(result.kind, gazette.kind);
    assert.equal(result.text, gazette.body ?? '');
    assert.deepEqual(result.items, gazette.kind === 'summary' ? ['標題：摘要'] : []);
  }
});

test('official full text is preserved, but only vetted passages reach PNG', () => {
  const select = (gazette) => releaseGazetteForComparison({ ...race, entries: entries.map(entry => ({ ...entry, gazette })) }, candidate, profile);
  const approved = gazettes['2026-10002-councilor-1'][1];
  const achievements = gazettes['2026-10018-councilor-1'][7];
  assert.equal(select(approved).excerpt, '①交通安全\n停車空間要足夠\n市區通暢好好行');
  assert.equal(select(achievements).excerpt, '');
  assert.equal(select(achievements).text, achievements.body);
  assert.equal(select({ ...approved, shareSpan: [-1, 5] }).excerpt, '');
  assert.equal(select({ kind: 'sections', body: 'headsubstantive', spans: [[4, 15]], shareSpan: [0, 8] }).excerpt, '');
  assert.equal(select({ kind: 'sections', body: 'headsubstantive', spans: [[4, 15]] }).excerpt, '');
});

test('release-only identity evidence binds by both IDs and rejects ballot or name drift', () => {
  const identities = read('../src/release-data/gazette-identity-20261206.json');
  const chunks = buildReleaseGazetteRaceChunks(results, gazettes, identities);
  const rows = [...chunks.values()].flat().filter(entry => entry.identity);
  assert.equal(rows.length, 60);
  for (const entry of rows) {
    const id = entry.identity;
    const c = { candidate_id: id.candidateId, person_id: id.personId, race_id: id.raceId,
      election_id: id.electionId, election_year: 2026, candidate_no: id.publicBallot, person_name: id.publicName };
    const fixture = { raceId: id.raceId, entries: [entry] };
    const p = { person: { person_id: id.personId }, candidate_records: [c] };
    assert.equal(releaseGazetteForComparison(fixture, c, p), null);
    assert.ok(releaseGazetteForComparison(fixture, c, p, [c]));
    const otherOccupant = { ...c, candidate_id: 'other-candidate', person_id: 'other-person',
      candidate_no: String(entry.ballot), person_name: '其他候選人' };
    assert.equal(releaseGazetteForComparison(fixture, c, p, [c, otherOccupant]), null);
    assert.ok(releaseGazetteForComparison(fixture, c, p, [c, { ...otherOccupant, race_id: 'another-race' }]));
    for (const patch of [{candidate_id:'someone-else'},{candidate_no:'999'},{person_name:'相似姓名'},{election_id:'other'}]) {
      assert.equal(releaseGazetteForComparison(fixture, {...c,...patch},p,[c]), null);
    }
    assert.equal(releaseGazetteForComparison({...fixture, entries:[{...entry, identity:undefined}]},c,p),null);
    assert.equal(releaseGazetteForComparison(fixture,c,{...p,candidate_records:[c,c]},[c]),null);
    const drifted = { ...c, candidate_id: 'new-candidate', person_id: 'new-person',
      candidate_no: String(entry.ballot), person_name: entry.name };
    const driftedProfile = { person: { person_id: drifted.person_id }, candidate_records: [drifted] };
    assert.equal(releaseGazetteForComparison(fixture, drifted, driftedProfile, [drifted]), null);
    const linkedWithOfficialNumber = { ...c, candidate_no: String(entry.ballot) };
    assert.ok(releaseGazetteForComparison(fixture, linkedWithOfficialNumber,
      { ...p, candidate_records: [linkedWithOfficialNumber] }, [linkedWithOfficialNumber]));
  }
});

const flushComparisonUpdates = () => new Promise(resolve => setImmediate(resolve));

test('candidate profiles and existing claims are emitted before a slow gazette', async () => {
  const profiles = [{ ...profile, public_claims: [{ claim_type: 'platform', claim_value: 'Existing policy' }] }];
  let resolveGazette;
  const slowGazette = new Promise(resolve => { resolveGazette = resolve; });
  const events = [];
  observeComparisonSources(Promise.resolve(profiles), slowGazette, {
    onProfiles: value => events.push(['profiles', value]),
    onGazette: value => events.push(['gazette', value]),
    onProfilesError: error => assert.fail(error),
  });
  await flushComparisonUpdates();
  assert.deepEqual(events, [['profiles', profiles]]);
  resolveGazette(race);
  await flushComparisonUpdates();
  assert.deepEqual(events, [['profiles', profiles], ['gazette', { status: 'ready', race }]]);
});

test('failed or missing gazettes stay distinct and do not fail the profile request', async () => {
  const profiles = [profile];
  for (const [gazette, status] of [[Promise.reject(new Error('chunk unavailable')), 'unavailable'],
    [Promise.resolve(null), 'ready']]) {
    const events = [];
    observeComparisonSources(Promise.resolve(profiles), gazette, {
      onProfiles: value => events.push(['profiles', value]),
      onGazette: value => events.push(['gazette', value]),
      onProfilesError: error => assert.fail(error),
    });
    await flushComparisonUpdates();
    assert.deepEqual(events, [['profiles', profiles], ['gazette', { status, race: null }]]);
  }
});

test('failed profile loads remain real errors and stale comparison results are ignored', async () => {
  const error = new Error('profiles unavailable');
  const events = [];
  observeComparisonSources(Promise.reject(error), Promise.resolve(race), {
    onProfiles: () => assert.fail('failed profiles must not be published'),
    onGazette: () => events.push('gazette'),
    onProfilesError: value => events.push(value),
  });
  await flushComparisonUpdates();
  assert.deepEqual(events, [error, 'gazette']);

  let resolveProfiles, rejectGazette;
  const cancel = observeComparisonSources(
    new Promise(resolve => { resolveProfiles = resolve; }),
    new Promise((_, reject) => { rejectGazette = reject; }),
    { onProfiles: () => assert.fail('stale profiles'), onGazette: () => assert.fail('stale gazette'),
      onProfilesError: () => assert.fail('stale profile error') },
  );
  cancel();
  resolveProfiles([profile]);
  rejectGazette(new Error('obsolete chunk failed'));
  await flushComparisonUpdates();
});
