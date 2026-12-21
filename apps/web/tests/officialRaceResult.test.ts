import { officialRaceNameAliases } from '../src/data/officialRaceNameAliases.ts';
import { correctedRaceResult, recountDeterminationNotice, recountVotes } from '../src/data/officialRecountNotices.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { applyOfficialRaceResult, hasPublishedCandidateOutcomes, type OfficialRaceResult } from '../src/lib/officialRaceResult.ts';
import { ballotMappings2026 } from '../src/data/ballotMappings2026.ts';
import type { PublicCandidate } from '../src/types/publicViews.ts';

const data = new URL('../src/data/', import.meta.url);
const directory = new URL('cec2026RaceResults/', data);
const files = fs.readdirSync(directory);
const races: Record<string, OfficialRaceResult> = Object.assign({}, ...files.map((file) =>
  JSON.parse(fs.readFileSync(new URL(file, directory), 'utf8'))));
const officialWinners = JSON.parse(fs.readFileSync(new URL('mobileOfficialResults20261204.json', data), 'utf8')) as Record<string, [number, string, string, number, number][]>;
const sample = races['2026-10018-councilor-7'];
function candidate(no: string | null, name: string, overrides: Partial<PublicCandidate> = {}) {
  return {
    candidate_id: 'candidate-' + no, person_id: null, candidate_no: no, person_name: name,
    vote_count: null, vote_rate: null, is_elected: null, election_result: 'unknown',
    registration_status: 'registered', ...overrides,
  } as PublicCandidate;
}

test('the immutable December 4 baseline agrees with its proclamation and excludes Hualien', () => {
  assert.equal(files.length, 22);
  assert.equal(Object.keys(races).length, 242);
  assert.deepEqual(Object.keys(races).sort(), Object.keys(officialWinners).sort());
  assert.deepEqual(Object.keys(races).sort(), ballotMappings2026.map(row => row.id).filter(id => id !== '2026-10015-mayor').sort());
  let candidates = 0;
  let winners = 0;
  for (const [id, result] of Object.entries(races)) {
    const mapping = ballotMappings2026.find(row => row.id === id);
    assert(mapping);
    const district = mapping.office === 'mayor' ? '00' : id.split('-').at(-1)?.padStart(2, '0');
    assert.equal(new URL(result.source).origin, 'https://vote.cec.gov.tw');
    assert(result.source.endsWith('/' + mapping.countyCode + district + '0000000000.html'));
    assert(typeof result.sha256 === 'string');
    assert.match(result.sha256, /^[a-f0-9]{64}$/u);
    assert.equal(new Set(result.rows.map(row => row[0])).size, result.rows.length);
    const total = result.rows.reduce((sum, row) => sum + row[2], 0);
    for (const [no, name, count, rate, elected] of result.rows) {
      assert(Number.isSafeInteger(no) && no > 0 && name.trim());
      assert(Number.isSafeInteger(count) && count >= 0 && rate >= 0 && rate <= 100);
      assert(Math.abs(rate - count * 100 / total) <= 0.005001);
      const official = officialWinners[id].find(row => row[0] === no);
      assert.equal(elected, Boolean(official));
      if (official) assert.equal(count, official[4]);
      winners += Number(elected);
      candidates++;
    }
  }
  assert.equal(winners, 940);
  assert.equal(candidates, 1570);
  assert.equal(races['2026-10015-mayor'], undefined);
  assert(races['2026-10009-mayor'].rows.some(row => row[1] === '劉建國' && row[2] === 178357));
});

test('fills winner and non-winner votes without replacing candidate identity, including name-only people', () => {
  const { candidates, unmatched } = applyOfficialRaceResult([candidate('1', '林夏陞'), candidate(null, '雲翔')], sample);
  assert.equal(candidates[0].person_id, null);
  assert.equal(candidates[0].candidate_id, 'candidate-1');
  assert.deepEqual(candidates.map(row => [row.vote_count, row.vote_rate, row.election_result]),
    [[423, 42.22, 'elected'], [80, 7.98, 'not_elected']]);
  assert.equal(candidates[1].candidate_no, '2');
  assert.equal(unmatched.length, 3);
});

test('mismatched names, ambiguous names, conflicting numbers and duplicate positions stay unlinked', () => {
  const roster = [candidate('1', '錯字'), candidate(null, '雲翔'), candidate('99', '雲翔'), candidate('3', '卡伊．馬賴'), candidate('03', '另一人')];
  const result = applyOfficialRaceResult(roster, sample);
  assert.deepEqual(result.candidates, roster);
  assert.deepEqual(result.unmatched, sample.rows);
});

test('existing different outcomes are not overwritten or mixed with the saved snapshot', () => {
  const input = [candidate('1', '林夏陞', { vote_count: 424 }), candidate('2', '雲翔')];
  const result = applyOfficialRaceResult(input, sample);
  assert.equal(result.candidates, input);
  assert.equal(result.resultsConflict, true);
  assert.equal(result.unmatched.length, 0);
});

test('unknown or incomplete outcomes are not zero elected; explicit historical losses still count', () => {
  assert.equal(hasPublishedCandidateOutcomes([]), false);
  assert.equal(hasPublishedCandidateOutcomes([candidate('1', '未知')]), false);
  assert.equal(hasPublishedCandidateOutcomes([candidate('1', '未當選', { election_result: 'not_elected' })]), true);
});

test('allows one reviewed bilingual alias only at the exact official race and ballot number', () => {
  const result = races['2026-10007-councilor-10'];
  const roster = [candidate(null, '王昌智')];
  assert.equal(applyOfficialRaceResult(roster, result).candidates[0].vote_count, 12);
  assert.equal(applyOfficialRaceResult(roster, { ...result, source: sample.source }).candidates[0].vote_count, null);
  assert.equal(applyOfficialRaceResult([...roster, candidate('5', '王昌智 Mac Lunai')], result).candidates[0].vote_count, null);
});

test('does not mix an unmatched newer winner with old winners or copy any stale votes', () => {
  const roster = [
    candidate('1', '林夏陞'),
    candidate('2', '姓名已更正', { is_elected: true, election_result: 'elected', vote_count: 500 }),
  ];
  const result = applyOfficialRaceResult(roster, sample);
  assert.equal(result.resultsConflict, true);
  assert.equal(result.candidates, roster);
  assert.equal(result.candidates[0].vote_count, null);
  assert.equal(result.candidates[1].vote_count, 500);
  assert.deepEqual(result.unmatched, []);
});

test('fails closed even with a vote-rate-only result on a duplicate number', () => {
  const roster = [candidate('1', '林夏陞', { vote_rate: 42.22 }), candidate('1', '另列'), candidate('2', '雲翔')];
  assert.equal(applyOfficialRaceResult(roster, sample).resultsConflict, true);
  assert.equal(applyOfficialRaceResult(roster, sample).candidates, roster);
});

test('reconciles all 12 reviewed spelling pairs without fuzzy matching or changing roster names', () => {
  assert.equal(officialRaceNameAliases.length, 12);
  assert.equal(new Set(officialRaceNameAliases.map(row => row.candidateId)).size, 12);
  let elected = 0;
  for (const alias of officialRaceNameAliases) {
    const mapping = ballotMappings2026.find(row => row.raceId === alias.raceId);
    assert(mapping);
    const result = races[mapping.id];
    const vote = result.rows.find(row => row[0] === alias.ballot && row[1] === alias.officialName);
    assert(vote);
    const verified = candidate(null, alias.publishedName, {
      candidate_id: alias.candidateId, person_id: alias.personId, race_id: alias.raceId,
    });
    const resultRow = applyOfficialRaceResult([verified], result).candidates[0];
    assert.equal(resultRow.person_name, alias.publishedName);
    assert.equal(resultRow.candidate_no, String(alias.ballot));
    assert.equal(resultRow.vote_count, vote[2]);
    assert.equal(resultRow.is_elected, vote[4]);
    assert.equal(applyOfficialRaceResult([{ ...verified, candidate_id: 'wrong-id' }], result).candidates[0].vote_count, null);
    assert.equal(applyOfficialRaceResult([{ ...verified, race_id: 'wrong-race' }], result).candidates[0].vote_count, null);
    assert.equal(applyOfficialRaceResult([{ ...verified, candidate_no: '99' }], result).candidates[0].vote_count, null);
    assert.match(alias.evidence, /^https:\/\/(?:eebulletin|pdps-dec)\.cec\.gov\.tw\//u);
    elected += Number(vote[4]);
  }
  assert.equal(elected, 7);
});


test('December 18 corrections replace precisely the known prior results for all 17 official rows', () => {
  assert.equal(Object.values(recountVotes).flat().length, 17);
  assert.equal(Object.keys(recountVotes).length, 3);
  for (const [id, rows] of Object.entries(recountVotes)) {
    const snapshot = correctedRaceResult(id, races[id] ?? null)!;
    assert.equal(snapshot.source, recountDeterminationNotice.url);
    assert.equal(snapshot.supersedes?.length, rows.length);
    const original = snapshot.supersedes!.map(([no, name, count, rate, elected]) =>
      candidate(String(no), name, { vote_count: count, vote_rate: rate, is_elected: elected }));
    const actual = applyOfficialRaceResult(original, snapshot);
    assert.equal(actual.resultsConflict, false);
    assert.deepEqual(actual.candidates.map(c => [Number(c.candidate_no), c.person_name, c.vote_count, c.is_elected]), rows);
    assert.equal(actual.unmatched.length, 0);
    const replay = applyOfficialRaceResult(actual.candidates, snapshot);
    assert.deepEqual(replay.candidates, actual.candidates);
    const later = [{ ...original[0], vote_count: 99999 }, ...original.slice(1)];
    assert.equal(applyOfficialRaceResult(later, snapshot).resultsConflict, true);
    assert.equal(applyOfficialRaceResult(later, snapshot).candidates, later);
  }
  assert.equal(correctedRaceResult('2026-10018-councilor-7', sample), sample);
});
