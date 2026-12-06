import assert from 'node:assert/strict';
import test from 'node:test';
import { hasProvenPropertySummary } from '../src/lib/propertyDisclosureLineage.ts';
import type { OfficialPropertyLineage, PropertyRecord, PropertySummary } from '../src/types/propertyDisclosure.ts';

const originalUrl = 'https://pdps-dec.cec.gov.tw/release/formal/files/1.pdf';
const correctionUrl = 'https://pdps-dec.cec.gov.tw/release/formal/files/2.pdf';
const lineage: OfficialPropertyLineage = {
  kind: 'partial-correction', originalUrl, correctionUrl, originalSha256: 'a'.repeat(64), correctionSha256: 'b'.repeat(64),
};
const entry: PropertyRecord = { year: 2026, id: '2026-10001-01-1', office: 'council', name: '測試', alternate: null, city: '臺北市',
  district: 1, number: 1, officials: [correctionUrl, originalUrl], personId: null };
const summary: PropertySummary = { id: entry.id, name: entry.name, official: originalUrl, civil: 'https://example.invalid',
  estimate: 7000, debt: null, debtCount: 0, date: null, categories: [], bundled: { land: 0, buildings: 0, landOverlapUncertain: false },
  filingHash: lineage.originalSha256 };

test('single original remains usable and ordinary multi-version data has no summary', () => {
  assert.equal(hasProvenPropertySummary({ ...entry, officials: [originalUrl] }, summary), true);
  assert.equal(hasProvenPropertySummary(entry, summary), false);
});

test('only a proved page-scoped correction retains the original financial summary', () => {
  const proved = { ...summary, officialLineage: lineage };
  assert.equal(hasProvenPropertySummary(entry, proved), true);
  assert.equal(hasProvenPropertySummary(entry, { ...proved, official: correctionUrl }), false);
  assert.equal(hasProvenPropertySummary(entry, { ...proved, filingHash: lineage.correctionSha256 }), false);
  assert.equal(hasProvenPropertySummary(entry, { ...proved, officialLineage: { ...lineage, correctionSha256: 'unknown' } }), false);
  assert.equal(hasProvenPropertySummary(entry, { ...proved, officialLineage: { ...lineage, correctionSha256: lineage.originalSha256 } }), false);
  assert.equal(hasProvenPropertySummary({ ...entry, officials: [originalUrl, correctionUrl, 'https://pdps-dec.cec.gov.tw/release/formal/files/3.pdf'] }, proved), false);
  assert.equal(hasProvenPropertySummary({ ...entry, officials: [originalUrl] }, proved), false);
  assert.equal(hasProvenPropertySummary({ ...entry, officials: [originalUrl, originalUrl] }, proved), false);
  assert.equal(hasProvenPropertySummary({ ...entry, name: '同名異字' }, proved), false);
});
