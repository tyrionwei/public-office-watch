import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { caseInventory, verifiedVoteSupplements } from './legislative-person-coverage.mjs';

const base = new URL('../apps/web/public/legislative-profiles/v1/', import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, base), 'utf8'));
const profiles = read('index.json').map((id) => read(id + '.json'));

test('independent official minutes inventory pins all 4 August 29 cases and 3 February/March reconsideration votes', () => {
  assert.equal(caseInventory.coverage, 'targeted_cases_only');
  const cases = verifiedVoteSupplements();
  assert.deepEqual(cases.map(({ date, meeting, page, cast }) => [date, meeting, page, cast.length]), [
    ['2025-08-29', 27, 67, 107], ['2025-08-29', 27, 68, 108],
    ['2025-08-29', 27, 69, 108], ['2025-08-29', 27, 70, 108],
    ['2025-02-11', 1, 6, 111],
    ['2025-03-12', 4, 38, 112], ['2025-03-12', 4, 39, 112],
  ]);
  const rows = Object.fromEntries(cases.map(({ id, cast }) => [id, cast.map(({name, choice, source}) => [name, choice, Number(source.split('#page=')[1])])]));
  const missingCase = { ...rows };
  delete missingCase[cases[0].id];
  assert.throws(() => verifiedVoteSupplements(caseInventory.votes, missingCase), /independently transcribed/);
  const missingVoter = { ...rows, [cases[0].id]: rows[cases[0].id].slice(1) };
  assert.throws(() => verifiedVoteSupplements(caseInventory.votes, missingVoter), /Official choice totals differ/);
  for (const { id, cast, date, meeting } of cases) {
    const published = profiles.flatMap((p) => (p.sessions[3]?.votes ?? [])
      .filter((v) => v.officialCaseId === id)
      .map(({ choice, source, date: publishedDate, meeting: publishedMeeting }) => {
        assert.equal(publishedDate, date);
        assert.equal(publishedMeeting, meeting);
        return [p.name, choice, source];
      }));
    assert.deepEqual(published.sort(), cast.map(({ name, choice, source }) => [name, choice, source]).sort());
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
