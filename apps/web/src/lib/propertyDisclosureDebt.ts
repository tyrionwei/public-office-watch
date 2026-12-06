import type { PropertySample } from '../types/propertyDisclosure';

export function propertyDebtCopy(row: Pick<PropertySample, 'debt' | 'debtStatus'>, en: boolean) {
  const unknown = row.debtStatus === 'unknown' || row.debt === null;
  const partial = row.debtStatus === 'partial';
  if (partial) return {
    label: en ? 'Known debt subtotal' : '已知債務小計',
    badge: en ? 'Partial' : '部分',
    detail: en ? 'The source marks this debt data as partial; it is not the full debt amount.' : '來源標示部分債務，並非完整債務總額。',
  };
  if (unknown) return {
    label: en ? 'Debt' : '債務',
    badge: en ? 'Unknown' : '未知',
    detail: en ? 'The source provides no debt total. This does not mean zero debt.' : '來源未提供債務金額，不代表零債務。',
  };
  return { label: en ? 'Debt (third-party compilation)' : '債務（民間整理）', badge: null, detail: null };
}
