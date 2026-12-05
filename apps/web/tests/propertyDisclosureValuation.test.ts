import assert from 'node:assert/strict';
import test from 'node:test';
import { propertyValuationWarnings } from '../src/lib/propertyDisclosureValuation.ts';

test('known land valuation limitations produce distinct bilingual warnings', () => {
  const warnings = propertyValuationWarnings(['land_use_varies','limited_land_comps','missing_land_zoning','land_use_varies'], false);
  assert.equal(warnings.length, 3);
  assert.match(warnings[0].label, /使用類別/);
  assert.match(warnings[1].label, /案例有限/);
  assert.match(warnings[2].label, /缺使用分區/);
  assert.match(propertyValuationWarnings(['missing_land_zoning'], true)[0].label, /Zoning/);
});

test('separate land estimates identify uncertainty, never assert double counting', () => {
  const warnings = propertyValuationWarnings(['separate_land_different_acquired_date','separate_land_unknown_acquired_date'], false);
  assert.match(warnings[0].label, /取得日期不同.*分開估值.*可能重複.*未確認/);
  assert.match(warnings[1].label, /取得日期不明.*分開估值.*可能重複.*未確認/);
  assert.deepEqual(propertyValuationWarnings(undefined,false), []);
  assert.deepEqual(propertyValuationWarnings([],true), []);
});
