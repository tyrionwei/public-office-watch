// Converts locally saved CEC candidate-vote HTML into county shards.
// Usage: node scripts/build-cec-2026-race-results.mjs PATH_TO_CEC_CACHE
// Cache contains <mapping-id>.html and <mapping-id>.url from the official portal.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const cache = process.argv[2];
assert(cache, 'Provide the directory containing the official HTML files');
const data = 'apps/web/src/data';
const mappings = fs.readFileSync(data + '/ballotMappings2026.ts', 'utf8')
  .split(/\r?\n/).filter(line => line.trim().startsWith('{"id"'))
  .map(line => JSON.parse(line.trim().replace(/,$/u, '')));
const winners = JSON.parse(fs.readFileSync(data + '/mobileOfficialResults20261204.json', 'utf8'));
const nameKey = name => name.normalize('NFC').replace(/[\s\u3000]/gu, '');
const plain = cell => cell.replace(/<[^>]*>/gu, '').replace(/&nbsp;|&#160;/gu, ' ').replace(/&amp;/gu, '&').trim();
// Exact, race-scoped spellings from the CEC result table and the December 4 proclamation.
const announcementSpellings = {
  '2026-66000-councilor-12/4': ['黄佳恬', '黃佳恬'],
  '2026-10004-councilor-13/1': ['曾國大 Masaw･Moto', '曾國大 Masaw．Moto'],
  '2026-10009-councilor-7/2': ['呂佶娜', '呂佶娜 Aniu‧Wuhsin'],
};
const counties = {};
const errors = [];
let parsed = 0;
for (const { id, countyCode, office } of mappings) {
  // Keep the existing publication hold for the Hualien county-head race.
  if (id === '2026-10015-mayor') continue;
  try {
    const bytes = fs.readFileSync(path.join(cache, id + '.html'));
    const source = fs.readFileSync(path.join(cache, id + '.url'), 'utf8').trim();
    const no = office === 'mayor' ? '00' : id.split('-').at(-1).padStart(2, '0');
    const sourceMatch = source.match(/^https:\/\/vote\.cec\.gov\.tw\/2026-local\/zh-TW\/(TC|T[123])\/(\d{17})\.html$/u);
    assert(sourceMatch && sourceMatch[2] === countyCode + no + '0000000000');
    assert.equal(sourceMatch[1] === 'TC', office === 'mayor');
    const html = bytes.toString('utf8');
    assert.match(html, /資料時間:[\s\S]{0,15}12\/04 13:02/u);
    const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/u)?.[1];
    assert(body, 'Missing results table');
    const rows = [];
    for (const tr of body.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gu)) {
      const cells = [...tr[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gu)].map(match => plain(match[1]));
      const [mark, number, name, , voteText, rateText] = cells;
      assert(cells.length === 7 && /^[1-9]\d*$/u.test(number) && name && !name.includes('&')
        && /^(?:\d+|\d{1,3}(?:,\d{3})+)$/u.test(voteText) && /^\d+(?:\.\d{1,2})?$/u.test(rateText) && ['', '◎', '●', '-', '＜'].includes(mark),
      JSON.stringify(cells));
      rows.push([Number(number), name, Number(voteText.replaceAll(',', '')), Number(rateText), mark === '◎' || mark === '●']);
    }
    assert(rows.length && new Set(rows.map(row => row[0])).size === rows.length);
    const total = rows.reduce((sum, row) => sum + row[2], 0);
    assert(total > 0 && rows.every(row => Math.abs(row[3] - row[2] * 100 / total) <= 0.005001), 'Vote rates do not match full roster totals');
    const actual = rows.filter(row => row[4]);
    const announced = winners[id];
    assert.equal(actual.length, announced.length, 'Elected count differs');
    for (const [number, name, , , votes] of announced) {
      const row = actual.find(r => r[0] === number);
      assert(row && row[2] === votes && (nameKey(row[1]) === nameKey(name)
        || announcementSpellings[id + '/' + number]?.join('|') === [row[1], name].join('|')),
        'Official announcement mismatch: ' + JSON.stringify({expected: [number, name, votes], found: row}));
    }
    (counties[countyCode] ??= {})[id] = { source, sha256: createHash('sha256').update(bytes).digest('hex'), rows };
    parsed += rows.length;
  } catch (error) {
    errors.push(id + ': ' + error.message);
  }
}
console.log(JSON.stringify({races: Object.values(counties).reduce((n,c) => n+Object.keys(c).length,0), parsed, errors},null,2));
if (errors.length) process.exit(1);
const out = data + '/cec2026RaceResults';
fs.mkdirSync(out, { recursive: true });
for (const [county, races] of Object.entries(counties)) {
  fs.writeFileSync(out + '/' + county + '.json', JSON.stringify(races) + '\n');
}
