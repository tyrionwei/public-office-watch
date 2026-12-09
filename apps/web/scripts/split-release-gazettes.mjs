import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const gazettes = JSON.parse(await readFile(join(root, 'src/release-data/platforms-20261206.json'), 'utf8'));
const mappings = (await readFile(join(root, 'src/data/ballotMappings2026.ts'), 'utf8'))
  .split(/\r?\n/).map(line => line.trim().replace(/,$/, '')).filter(line => line.startsWith('{"id"')).map(line => JSON.parse(line));
const available = {};
const labels = Object.fromEntries(mappings.map(x => [x.id, x.constituencyName]));
const counties = new Map();
for (const [race, rows] of Object.entries(gazettes)) {
  const code = /^2026-(\d{5})-/.exec(race)?.[1];
  if (!code || !Object.hasOwn(labels, race)) throw new Error('Unrecognized 2026 council race: ' + race);
  const readable = Object.entries(rows).filter(([, row]) => row.kind !== 'source');
  if (!readable.length) continue;
  available[race] = readable.map(([ballot]) => Number(ballot));
  if (!counties.has(code)) counties.set(code, {});
  counties.get(code)[race] = Object.fromEntries(readable);
}
const target = join(root, 'public/gazettes/20261206');
await mkdir(target, { recursive: true });
for (const [county, rows] of counties) {
  await writeFile(join(target, county + '.json'), JSON.stringify(rows) + '\n');
}
await writeFile(join(root, 'src/release-data/gazette-index-20261206.json'), JSON.stringify({ labels, available }) + '\n');
console.log('Generated ' + counties.size + ' county shards and ' + Object.keys(available).length + ' readable races.');
