import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { loadPropertyProfile, type PropertyProfileShard } from 'virtual:pow-property-profiles';
import { useI18n } from '../i18n';
import { hasProvenPropertySummary } from '../lib/propertyDisclosureLineage';
import { propertyDisclosuresPath } from '../routes/routePaths';
import { ProfilePropertyDisclosures, propertyCitiesEn } from './PropertyDisclosuresView';

const directoryPath = propertyDisclosuresPath();

export default function PublicProfilePropertyDisclosures({ personId, onFiling }: {
  personId: string;
  onFiling?: (filing: { personId: string; year: number; id: string }) => void;
}) {
  const { language } = useI18n();
  const [result, setResult] = useState<{ personId: string; data: PropertyProfileShard | null }>();
  useEffect(() => {
    let active = true;
    const retrieval = loadPropertyProfile(personId);
    void retrieval?.then(
      (data) => { if (active) setResult({ personId, data }); },
      () => { if (active) setResult({ personId, data: null }); },
    );
    return () => { active = false; };
  }, [personId]);

  useEffect(() => {
    if (result?.personId !== personId || !result.data) return;
    const first = result.data.entries.filter((entry) => entry.personId === personId).sort((a, b) => b.year - a.year)[0];
    if (first) onFiling?.({ personId, year: first.year, id: first.id });
  }, [personId, result, onFiling]);

  if (result?.personId !== personId) return null;
  if (!result.data) {
    return <Link className="text-accent underline" to={directoryPath}>{language === 'en'
      ? 'Could not load this filing. View the asset disclosures directory.'
      : '暫時無法載入此申報，請前往財產申報專區。'}</Link>;
  }
  const { entries, summaries } = result.data;
  const summariesById = new Map(summaries.map((summary) => [summary.id, summary]));
  return <ProfilePropertyDisclosures personId={personId} entries={entries} directoryPath={directoryPath} getSummary={(entry) => {
    const summary = summariesById.get(entry.id);
    if (!summary || !hasProvenPropertySummary(entry, summary)) return undefined;
    return {
      ...summary, city: entry.city, cityEn: propertyCitiesEn[entry.city] ?? entry.city,
      number: entry.number, personId: entry.personId,
    };
  }} />;
}
