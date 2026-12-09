import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { caseInventory, isDistinctElectronicVote, verifiedVoteSupplements } from './legislative-person-coverage.mjs';

const base = new URL('../apps/web/public/legislative-profiles/v1/', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, base), 'utf8'));
const profiles = read('index.json').map((id) => read(id + '.json'));

test('independent official minutes inventory pins four August 29 cases and eight reconsiderations', () => {
  assert.equal(caseInventory.coverage, 'targeted_cases_only');
  const cases = verifiedVoteSupplements();
  assert.deepEqual(cases.map(({ date, meeting, page, cast }) => [date, meeting, page, cast.length]), [
    ['2025-08-29', 27, 67, 107], ['2025-08-29', 27, 68, 108],
    ['2025-08-29', 27, 69, 108], ['2025-08-29', 27, 70, 108],
    ['2025-02-11', 1, 6, 111],
    ['2025-03-12', 4, 38, 112], ['2025-03-12', 4, 39, 112],
    ['2024-06-21', 19, 7, 113], ['2024-06-21', 19, 9, 113],
    ['2025-01-10', 17, 6, 113], ['2025-04-11', 7, 5, 112], ['2025-12-05', 12, 16, 109],
  ]);
  const rows = Object.fromEntries(cases.map(({ id, cast }) => [id, cast.map(({name, choice, source}) => [name, choice, Number(source.split('#page=')[1])])]));
  const missingCase = { ...rows };
  delete missingCase[cases[0].id];
  assert.throws(() => verifiedVoteSupplements(caseInventory.votes, missingCase), /independently transcribed/);
  const missingVoter = { ...rows, [cases[0].id]: rows[cases[0].id].slice(1) };
  assert.throws(() => verifiedVoteSupplements(caseInventory.votes, missingVoter), /Official choice totals differ/);
  for (const { id, cast, date, meeting, session, decisionAxis } of cases) {
    const published = profiles.flatMap((p) => (p.sessions[session]?.votes ?? [])
      .filter((v) => v.officialCaseId === id)
      .map(({ choice, source, date: publishedDate, meeting: publishedMeeting, decisionAxis: publishedAxis }) => {
        assert.equal(publishedDate, date);
        assert.equal(publishedMeeting, meeting);
        assert.equal(publishedAxis, decisionAxis);
        return [cast[0].personId ? p.personId : p.name, choice, source];
      }));
    assert.deepEqual(published.sort(), cast.map(({ personId, name, choice, source }) => [personId ?? name, choice, source]).sort());
  }
  const han = profiles.find(({ name }) => name === '韓國瑜');
  const feb = han.sessions[3].votes.find(({ officialCaseId }) => officialCaseId === cases[4].id);
  assert.equal(feb.choice, 'yes');
  assert.equal(feb.decisionAxis, 'maintain_resolution');
  assert.match(feb.title, /是否維持院會原決議/);
  assert.match(feb.source, /#page=6$/);
});

test('official original-only written question is preserved, without inventing a day or reply', () => {
  const [evidence] = caseInventory.written;
  const lu = profiles.find(({ name }) => name === '羅智強');
  const matching = lu.sessions[1].written.filter(({ officialCaseId }) => officialCaseId === evidence.id);
  assert.equal(matching.length, 1);
  assert.equal(matching[0].status, 'original_only');
  assert.equal(matching[0].source, evidence.source);
  assert.equal(matching[0].meeting, 21);
  assert.equal(matching[0].date, undefined);
  assert.equal(matching[0].reply, undefined);
});

test('unknown roll-call completeness cannot publish a general-vote participation ratio for any profile', () => {
  assert.equal(profiles.length, 123);
  for (const profile of profiles) for (const session of Object.values(profile.sessions)) {
    assert.equal(session.voteCoverage.status, 'incomplete');
    assert.equal(session.eligible.votes, null);
  }
});

test('mixed paper and electronic decisions are preserved as separate cases', () => {
  const mixed = caseInventory.votes.filter((item) => item.distinctElectronicVotes);
  assert.deepEqual(mixed.map(({ date }) => date), ['2025-01-10', '2025-04-11']);
  const expected = [
    { '10:12': 110, '10:23': 111, '10:28': 111 },
    { '10:12': 110, '10:14': 110, '10:16': 110, '10:17': 110, '10:20': 110, '10:21': 110, '10:28': 110, '10:31': 110 },
  ];
  for (const [i, item] of mixed.entries()) {
    const count = {}, records = profiles.flatMap((p) => p.sessions[item.session]?.votes ?? [])
      .filter((vote) => vote.date === item.date && vote.meeting === item.meeting);
    for (const vote of records.filter((row) => !row.officialCaseId)) {
      assert(isDistinctElectronicVote(vote, item));
      count[vote.time] = (count[vote.time] ?? 0) + 1;
    }
    assert.deepEqual(count, expected[i]);
    assert.equal(records.length, Object.values(expected[i]).reduce((a, n) => a + n, 0) + item.reported.yes + item.reported.no);
    const sample = records.find((row) => !row.officialCaseId);
    assert(!isDistinctElectronicVote({ ...sample, time: undefined }, item));
    assert(!isDistinctElectronicVote({ ...sample, officialCaseId: item.id }, item));
    assert(!isDistinctElectronicVote({ ...sample, source: item.source }, item));
  }
});
