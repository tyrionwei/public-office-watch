export type PropertyBasis = 'declared' | 'estimate' | 'mixed' | 'unvalued' | 'compiled';
export type PropertyCategory = {
  category: 'land' | 'buildings' | 'deposits' | 'securities' | 'investment' | 'insurance' | 'vehicles' | 'cash' | 'valuables' | 'receivables' | 'vessels' | 'aircraft' | 'virtualAssets';
  count: number;
  amount: number | null;
  basis: PropertyBasis;
  unvalued?: number;
};

export type OfficialPropertyLineage = {
  kind: 'partial-correction';
  originalUrl: string; originalSha256: string;
  correctionUrl: string; correctionSha256: string;
};

export type PropertyValuationLimit = 'land_use_varies' | 'limited_land_comps' | 'missing_land_zoning'
  | 'separate_land_different_acquired_date' | 'separate_land_unknown_acquired_date';

export type PropertySample = {
  id: string; name: string; city: string; cityEn: string; number: number; date: string | null;
  estimate: number | null; debt: number | null; debtCount: number;
  debtUnvalued?: number; debtStatus?: 'unknown' | 'partial' | 'provided'; hasBundledEntries?: boolean;
  filingHash?: string; officialLineage?: OfficialPropertyLineage;
  valuationLimits?: PropertyValuationLimit[];
  amountUnderReview?: boolean; excludedAnomalousAmounts?: boolean;
  bundled: { land: number; buildings: number; landOverlapUncertain: boolean };
  categories: PropertyCategory[]; official: string; civil: string; personId: string | null;
};

export type PropertyRecord = {
  id: string; year: number; office: string; name: string; alternate: string | null;
  city: string; district: number; number: number; officials: string[]; personId: string | null;
};

export type PropertySummary = Omit<PropertySample, 'city' | 'cityEn' | 'number' | 'personId'>;
