import assert from 'node:assert/strict';
import test from 'node:test';
import { propertyDebtCopy } from '../src/lib/propertyDisclosureDebt.ts';

test('partial debt uses a known subtotal label independently of unvalued row count', () => {
  const row = { debt: 10_000, debtStatus: 'partial' as const, debtUnvalued: 0 };
  assert.equal(propertyDebtCopy(row, false).label, '已知債務小計');
  assert.match(propertyDebtCopy(row, false).detail ?? '', /來源標示部分/);
  assert.equal(propertyDebtCopy(row, true).badge, 'Partial');
  assert.equal(propertyDebtCopy({ debt: 0, debtStatus: 'partial' }, false).badge, '部分');
  assert.equal(propertyDebtCopy({ debt: null, debtStatus: 'partial' }, false).badge, '部分');
});

test('unknown debt is not the same as a provided zero', () => {
  assert.match(propertyDebtCopy({ debt: null, debtStatus: 'unknown' }, false).detail ?? '', /不代表零債務/);
  assert.equal(propertyDebtCopy({ debt: 0, debtStatus: 'provided' }, false).badge, null);
  assert.equal(propertyDebtCopy({ debt: 123, debtStatus: 'provided' }, true).badge, null);
  assert.equal(propertyDebtCopy({ debt: null }, false).badge, '未知');
});
