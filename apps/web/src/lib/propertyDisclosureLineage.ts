import type { OfficialPropertyLineage, PropertyRecord, PropertySummary } from '../types/propertyDisclosure';

const officialPdf = /^https:\/\/pdps-dec\.cec\.gov\.tw\/release\/formal\/files\/\d+\.pdf$/u;
const sha256 = /^[0-9a-f]{64}$/u;

export function hasProvenPropertySummary(entry: PropertyRecord, summary: PropertySummary): boolean {
  if (entry.id !== summary.id || entry.name !== summary.name) return false;
  if (entry.officials.length === 1) {
    return !summary.officialLineage && entry.officials[0] === summary.official;
  }
  const lineage: OfficialPropertyLineage | undefined = summary.officialLineage;
  return Boolean(lineage?.kind === 'partial-correction'
    && entry.officials.length === 2
    && lineage.originalUrl === summary.official
    && lineage.originalSha256 === summary.filingHash
    && officialPdf.test(lineage.originalUrl) && officialPdf.test(lineage.correctionUrl)
    && lineage.originalUrl !== lineage.correctionUrl
    && sha256.test(lineage.originalSha256) && sha256.test(lineage.correctionSha256)
    && lineage.originalSha256 !== lineage.correctionSha256
    && entry.officials.includes(lineage.originalUrl) && entry.officials.includes(lineage.correctionUrl));
}
