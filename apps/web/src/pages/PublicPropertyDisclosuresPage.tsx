import { hasProvenPropertySummary } from '../lib/propertyDisclosureLineage';
import { propertyDisclosuresPath } from '../routes/routePaths';
import type { PropertyRecord, PropertySample, PropertySummary } from '../types/propertyDisclosure';
import { ProfilePropertyDisclosures, PropertyDisclosuresDirectory, propertyCitiesEn } from './PropertyDisclosuresView';

const assets = import.meta.glob('../release-data/property-{index,categories}.json', { eager: true, import: 'default' });
const entries = assets['../release-data/property-index.json'] as PropertyRecord[];
const summaries = assets['../release-data/property-categories.json'] as PropertySummary[];
if (!entries?.length || !summaries?.length) throw new Error('Approved asset disclosure files are missing.');
const summariesById = new Map(summaries.map((summary) => [summary.id, summary]));
function getSummary(entry: PropertyRecord): PropertySample | undefined {
  const summary = summariesById.get(entry.id);
  if (!summary || !hasProvenPropertySummary(entry, summary)) return undefined;
  return {
    ...summary, city: entry.city, cityEn: propertyCitiesEn[entry.city] ?? entry.city,
    number: entry.number, personId: entry.personId,
  };
}

const config = { entries, getSummary, directoryPath: propertyDisclosuresPath() };

export function PublicPropertyDisclosuresPage() {
  return <PropertyDisclosuresDirectory {...config} />;
}

export function ProfilePublicPropertyDisclosures({ personId }: { personId: string }) {
  return <ProfilePropertyDisclosures {...config} personId={personId} />;
}
