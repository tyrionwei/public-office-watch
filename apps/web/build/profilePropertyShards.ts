import type { PropertyRecord, PropertySummary } from '../src/types/propertyDisclosure';

// Derive profile-only assets from the same approved input as the national directory.
// Use the persisted person ID, never a candidate name or an inferred identity.
export function buildProfilePropertyShards(entries: PropertyRecord[], summaries: PropertySummary[]) {
  const summariesById = new Map(summaries.map((summary) => [summary.id, summary]));
  const people = new Map<string, string>();
  const shards = new Map<string, { entries: PropertyRecord[]; summaries: PropertySummary[] }>();
  for (const entry of entries) {
    if (!entry.personId) continue;
    // Public person IDs are UUIDs; the first byte distributes records consistently.
    const byte = entry.personId.slice(0, 2);
    if (!/^[a-f0-9]{2}$/i.test(byte)) throw new Error('Invalid person ID in property index.');
    const bucket = (Number.parseInt(byte, 16) % 64).toString(16).padStart(2, '0');
    people.set(entry.personId, bucket);
    const shard = shards.get(bucket) ?? { entries: [], summaries: [] };
    shards.set(bucket, shard);
    shard.entries.push(entry);
    const summary = summariesById.get(entry.id);
    if (summary) shard.summaries.push(summary);
  }
  return { people, shards };
}
