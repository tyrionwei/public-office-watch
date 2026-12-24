import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mobileOfficialResults, type MobileOfficialResult } from '../src/data/mobileOfficialResults.ts';
import { findMobileOfficialResult, mobileInaugurationStatus, taipeiElectionDate } from '../src/lib/mobileOfficialResult.ts';
const votingDate = '2026-11-28';
const today = '2026-12-04';
const id = '2026-63000-councilor-1';
const fixture: MobileOfficialResult = { mappingId: id, declaration: {
  notice: { url: 'https://web.cec.gov.tw/api/file/fixture.pdf', documentNumber: 'TEST', issuedOn: today },
  winners: [{ name: 'Fixture A', ballotNumber: 2 }, { name: 'Fixture B', ballotNumber: 1 }],
} };
test('Taipei calendar boundary and an empty release list stays pending', () => {
  assert.equal(taipeiElectionDate(new Date('2026-11-28T16:00:00Z')), '2026-11-29');
  assert.equal(findMobileOfficialResult([], id, today, votingDate), null);
});
test('official notice matches exact constituency, date and unique record', () => {
  assert.equal(findMobileOfficialResult([fixture], id, today, votingDate)?.declaration?.winners.length, 2);
  for (const [rows, key, day] of [
    [[fixture, fixture], id, today],
    [[fixture], '2026-63000-councilor-2', today],
    [[fixture], id, votingDate],
  ] as const) assert.equal(findMobileOfficialResult(rows, key, day, votingDate), null);
  assert.equal(findMobileOfficialResult([fixture], id, '2026-12-03', votingDate)?.declaration, undefined);
  for (const availableOn of ['2026-12-03', '2026-12-05', '2026-02-30', 'invalid']) {
    assert.equal(findMobileOfficialResult([{ ...fixture, declarationAvailableOn: availableOn }], id, today, votingDate)?.declaration, undefined);
  }
  assert.ok(findMobileOfficialResult([{ ...fixture, declarationAvailableOn: today }], id, today, votingDate)?.declaration);
  assert.equal(findMobileOfficialResult([{ ...fixture, declaration: { ...fixture.declaration!, notice: {
    ...fixture.declaration!.notice, url: 'https://vote.cec.gov.tw/provisional',
  } } }], id, today, votingDate)?.declaration, undefined);
});
test('recount and inauguration statuses use their own evidence', () => {
  const notice = { url: 'https://www.judicial.gov.tw/fixture', documentNumber: 'TEST', issuedOn: today };
  assert.equal(findMobileOfficialResult([{ mappingId: id, recount: notice }], id, today, votingDate)?.recount, notice);
  assert.equal(mobileInaugurationStatus({ status: 'scheduled', date: '2026-12-25', sourceUrl: notice.url }, today), 'scheduled');
  assert.equal(mobileInaugurationStatus({ status: 'scheduled', date: '2026-12-03', sourceUrl: notice.url }, today), null);
  assert.equal(mobileInaugurationStatus({ status: 'took-office', date: '2026-12-03', sourceUrl: notice.url }, today), 'took-office');
});

test('release snapshot includes 941 winners across 243 reviewed races with the December 18 corrections', () => {
  assert.equal(mobileOfficialResults.length, 243);
  assert.equal(new Set(mobileOfficialResults.map(row => row.mappingId)).size, 243);
  const declarations = mobileOfficialResults.flatMap(row => row.declaration ? [row.declaration] : []);
  assert.equal(declarations.length, 243);
  assert.equal(declarations.reduce((count, result) => count + result.winners.length, 0), 941);
  const find = (key: string) => findMobileOfficialResult(mobileOfficialResults, key, today, votingDate);
  assert.equal(find('2026-10015-mayor')?.declaration, undefined);
  const recountDay = (key: string) => findMobileOfficialResult(mobileOfficialResults, key, '2026-12-18', votingDate);
  assert.equal(findMobileOfficialResult(mobileOfficialResults, '2026-10015-mayor', '2026-12-17', votingDate)?.declaration, undefined);
  assert.equal(recountDay('2026-10015-mayor')?.declaration?.winners[0].votes, 62786);
  assert.equal(recountDay('2026-10015-mayor')?.declaration?.notice.url, 'https://web.cec.gov.tw/api/file/75e342d7-567e-48b9-bf11-bf9bf690df09.pdf#page=2');
  assert.equal(recountDay('2026-10015-mayor')?.declaration?.notice.issuedOn, '2026-12-04');
  assert.equal(recountDay('2026-10015-mayor')?.correction?.url, 'https://web.cec.gov.tw/central/article/66717');
  assert.equal(recountDay('2026-10015-mayor')?.correction?.issuedOn, '2026-12-18');
  assert.equal(recountDay('2026-66000-councilor-4')?.declaration?.winners.find(w => w.ballotNumber === 9)?.votes, 11383);
  assert.ok(find('2026-10015-councilor-1')?.declaration);
  const yunlin = find('2026-10009-mayor');
  assert.equal(yunlin?.declaration?.winners[0].name, '劉建國');
  assert.equal(yunlin?.declaration?.notice.issuedOn, '2026-12-04');
  assert.equal(yunlin?.declaration?.winners[0].votes, undefined);
  assert.equal(recountDay('2026-10009-mayor')?.declaration?.winners[0].votes, 178338);
  assert.equal(find('2026-10009-councilor-7')?.recount, undefined);
  assert.ok(find('2026-66000-councilor-12')?.declaration?.winners.some(row => row.name === '黃佳恬'));
  assert.ok(find('2026-10009-councilor-7')?.declaration?.winners.some(row => row.name === '呂佶娜 Aniu‧Wuhsin'));
});
