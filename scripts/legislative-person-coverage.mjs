import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
export const caseInventory = read('./legislative-person-official-case-inventory.json');
const voterRows = read('./legislative-person-official-case-rosters.json');
const choices = ['yes', 'no', 'abstain'];

export function verifiedVoteSupplements(inventory = caseInventory.votes, rows = voterRows) {
  const keys = inventory.map((item) => item.id);
  assert.equal(new Set(keys).size, keys.length, 'Repeated official case in the independent inventory');
  assert.deepEqual(Object.keys(rows).sort(), [...keys].sort(), 'Vote roster cases must match the independently transcribed inventory');
  return inventory.map((item) => {
    const counts = { yes: 0, no: 0, abstain: 0 };
    const seen = new Set();
    const cast = rows[item.id].map(([name, choice, page]) => {
      assert(name && !seen.has(name), 'Repeated or empty name in ' + item.id);
      assert(choices.includes(choice) && Number.isInteger(page) && page > 0, 'Invalid ballot evidence in ' + item.id);
      seen.add(name);
      counts[choice]++;
      return { name, choice, source: item.source + '#page=' + page };
    });
    assert.deepEqual(counts, item.reported, 'Official choice totals differ for ' + item.id);
    return { ...item, cast };
  });
}

export function applyVerifiedLegislativeSupplements({lookup, insert, stats}) {
  const votes = verifiedVoteSupplements();
  const datesBySitting = new Map();
  for (const item of votes) datesBySitting.set(item.session + ':' + item.meeting, item);
  const voters = new Set(votes.flatMap((item) => item.cast.map((voter) => lookup(voter.name))));
  assert(!voters.has(undefined), 'Official roster contains an unmapped person');
  for (const profile of voters) {
    for (const item of datesBySitting.values()) {
      assert(!profile.sessions[item.session]?.votes.some((vote) => vote.date === item.date && vote.meeting === item.meeting),
        'Legacy ballot on a supplemental sitting: reconcile duplicate case identities first');
    }
  }
  for (const item of votes) {
    const before = stats[item.session]?.votes ?? 0;
    for (const voter of item.cast) {
      insert(lookup(voter.name), item.session, 'votes', {
        title: item.title, date: item.date, meeting: item.meeting, choice: voter.choice,
        source: voter.source, officialCaseId: item.id, decisionAxis: item.decisionAxis,
      }, item.id);
    }
    assert.equal(stats[item.session].votes - before, item.cast.length, 'Unmapped or out-of-tenure official voter in ' + item.id);
  }
  for (const item of caseInventory.written) {
    const before = stats[item.session]?.written ?? 0;
    const profile = lookup(item.name);
    assert(profile && !profile.sessions[item.session]?.written.some((row) => row.source === item.source));
    // The original identifies the sitting, not the item's particular day within the sitting.
    insert(profile, item.session, 'written', {
      title: item.title, meeting: item.meeting, source: item.source, status: 'original_only', officialCaseId: item.id,
    }, item.id);
    assert.equal(stats[item.session].written - before, 1, 'Verified written question missing from projection');
  }
  return { status: caseInventory.coverage, cases: votes.map(({cast, ...item}) => ({...item, castCount: cast.length})), written: caseInventory.written };
}
