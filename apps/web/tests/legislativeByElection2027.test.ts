import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLegislativeByElection2027 } from '../src/data/legislativeByElection2027.ts';

const now = new Date('2026-12-25T17:30:00+08:00');
test('CEC by-election notice uses exactly eight current county entries and the confirmed local schedule', () => {
  const expected = { 'county-66000': 7, 'county-67000': 3, 'county-64000': 8,
    'county-10007': 4, 'county-10009': 2, 'county-10010': 1, 'county-10020': null, 'county-09020': null };
  for (const [id, district] of Object.entries(expected)) {
    const entry = findLegislativeByElection2027(id, now);
    assert.ok(entry);
    assert.equal(entry.district, district);
    assert.deepEqual([entry.announcementDate, entry.registrationStarts, entry.registrationEnds, entry.candidateListDate],
      ['2026-12-29', '2027-01-04', '2027-01-08', '2027-03-02']);
    assert.deepEqual([entry.votingDate, entry.opensAt, entry.closesAt], ['2027-03-13', '08:00', '16:00']);
    assert.equal(entry.sourceUrl, 'https://web.cec.gov.tw/central/article/66719');
  }
  for (const id of [null, 'national', 'county-63000', 'district-6602700', 'taipei-city']) {
    assert.equal(findLegislativeByElection2027(id, now), null);
  }
});

test('by-election notice is upcoming only, with the CEC Taipei polling close', () => {
  const id = 'county-66000';
  assert.equal(findLegislativeByElection2027(id, new Date('2026-12-17T23:59:59+08:00')), null);
  assert.ok(findLegislativeByElection2027(id, new Date('2027-03-13T15:59:59+08:00')));
  assert.equal(findLegislativeByElection2027(id, new Date('2027-03-13T16:00:00+08:00')), null);
});

test('stage routes resolve the same official constituency as the exact county ID', () => {
  for (const [slug, county] of [
    ['taichung-city', 'county-66000'], ['tainan-city', 'county-67000'],
    ['kaohsiung-city', 'county-64000'], ['changhua-county', 'county-10007'],
    ['yunlin-county', 'county-10009'], ['chiayi-county', 'county-10010'],
    ['chiayi-city', 'county-10020'], ['kinmen-county', 'county-09020'],
  ]) {
    assert.ok(findLegislativeByElection2027(slug, now));
    assert.deepEqual(findLegislativeByElection2027(slug, now), findLegislativeByElection2027(county, now));
  }
});
