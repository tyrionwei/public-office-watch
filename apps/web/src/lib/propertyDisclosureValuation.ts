import type { PropertyValuationLimit } from '../types/propertyDisclosure';

const warnings: Record<PropertyValuationLimit, [string, string]> = {
  land_use_varies: ['土地使用類別不一，估值可能有落差。', 'Land use classifications vary, which can affect estimates.'],
  limited_land_comps: ['可供比對的土地成交案例有限。', 'Comparable land sales are limited.'],
  missing_land_zoning: ['部分土地缺使用分區資料，估值有不確定性。', 'Zoning data are unavailable for some land, increasing uncertainty.'],
  separate_land_different_acquired_date: ['部分土地與建物取得日期不同，來源分開估值，可能重複計入，尚未確認。', 'Some land and buildings have different acquisition dates and were valued separately; possible overlap is unconfirmed.'],
  separate_land_unknown_acquired_date: ['部分土地或建物取得日期不明，來源分開估值，可能重複計入，尚未確認。', 'Some land or building acquisition dates are unknown and the values were estimated separately; possible overlap is unconfirmed.'],
};

export function propertyValuationWarnings(limits: readonly PropertyValuationLimit[] | undefined, en: boolean) {
  const unique = new Set(limits ?? []);
  return ([...Object.keys(warnings)] as PropertyValuationLimit[])
    .filter((flag) => unique.has(flag))
    .map((flag) => ({ flag, label: warnings[flag][en ? 1 : 0] }));
}
