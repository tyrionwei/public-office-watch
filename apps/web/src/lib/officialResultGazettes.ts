import type { ReleaseGazette } from '../types/releaseGazette.ts';

type GazetteRows = Record<string, Record<string, ReleaseGazette>>;
const loads = new Map<string, Promise<GazetteRows>>();

export function isReleaseGazette(value:unknown):value is ReleaseGazette {
  if(!value||typeof value!=='object')return false;
  const v=value as Record<string,unknown>;
  if(v.kind==='source')return true;
  if(v.kind==='summary')return Array.isArray(v.items)&&v.items.every(item=>Array.isArray(item)&&item.length===2&&item.every(text=>typeof text==='string'));
  if(v.kind!=='text'&&v.kind!=='sections')return false;
  if(typeof v.body!=='string')return false;
  const span=(s:unknown)=>Array.isArray(s)&&s.length===2&&s.every(Number.isInteger)&&s[0]>=0&&s[1]>s[0]&&s[1]<=(v.body as string).length;
  return (v.shareSpan===undefined||span(v.shareSpan))&&(v.kind==='text'||Array.isArray(v.spans)&&v.spans.every(span));
}

export async function loadOfficialResultGazette(race: string, ballot: number) {
  const county = /^2026-(\d{5})-/.exec(race)?.[1];
  if (!county) throw new Error('Invalid official result race');
  let task = loads.get(county);
  if (!task) {
    task = fetch(import.meta.env.BASE_URL + 'gazettes/20261206/' + county + '.json')
      .then(async response => {
        if (!response.ok) throw new Error('Gazette not available');
        const data=await response.json();
        if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid gazette shard');
        return data as GazetteRows;
      })
      .catch(error => { loads.delete(county); throw error; });
    loads.set(county, task);
  }
  const result = (await task)[race]?.[String(ballot)];
  if (!isReleaseGazette(result)||result.kind==='source'){
    if(loads.get(county)===task)loads.delete(county);
    throw new Error('Gazette row missing or malformed');
  }
  return result;
}
