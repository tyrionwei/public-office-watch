import assert from 'node:assert/strict';
import test from 'node:test';
import { daysUntilElection, isDatedVoting, isOpenVotingDate, isPollingClosedPendingResults, taipeiElectionDate } from '../src/lib/electionTiming.ts';

test('uses Taipei midnight even when the UTC date has not changed', () => {
  const last = new Date('2027-03-06T15:59:59Z');
  const next = new Date('2027-03-06T16:00:00Z');
  assert.equal(taipeiElectionDate(next), '2027-03-07');
  assert.equal(isOpenVotingDate('2027-03-06', last), true);
  assert.equal(isOpenVotingDate('2027-03-06', next), false);
});

test('known polling close ends promotion, without fabricating the result', () => {
  const before = new Date('2026-11-28T07:59:59Z');
  const close = new Date('2026-11-28T08:00:00Z');
  assert.equal(daysUntilElection('2026-11-28', before), 0);
  assert.equal(daysUntilElection('2026-11-28', close), null);
  assert.equal(isDatedVoting('announced', '2026-11-28', close), false);
  assert.equal(isPollingClosedPendingResults('announced', '2026-11-28', close), true);
  assert.equal(isPollingClosedPendingResults('completed', '2026-11-28', close), false);
  assert.equal(isPollingClosedPendingResults('cancelled', '2026-11-28', close), false);
  assert.equal(isDatedVoting('upcoming', '2027-02-30', close), false);
  assert.equal(isDatedVoting('upcoming', null, close), false);
});
