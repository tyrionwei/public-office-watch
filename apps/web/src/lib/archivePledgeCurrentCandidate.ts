import type { PublicCandidate } from '../types/publicViews';
import type { OfficialRaceResult } from './officialRaceResult';
type ExpectedPledge = {name:string; ballot:number; personId?:string};
const exactName = (name:string) => name.normalize('NFC').trim();
/** Establish a current public candidacy, not a new cross-election identity.
 * An exact race, unique ballot, official vote/outcome and candidate name (or an
 * independently reviewed person ID) must agree. Do not use rendered overlay. */
export function resolveCurrentPledgeCandidate(row:ExpectedPledge,raceId:string,candidates:PublicCandidate[],result:OfficialRaceResult|null):string|null {
 const official=result?.rows.filter(v=>v[0]===row.ballot);
 if(official?.length!==1||official[0][4]!==true||!Number.isSafeInteger(official[0][2])||official[0][2]<0)return null;
 const matching=candidates.filter(c=>c.race_id===raceId&&c.candidate_no===String(row.ballot));
 if(matching.length!==1)return null;
 const c=matching[0];
 if(!c.person_id||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.test(c.person_id)||c.election_year!==2026||c.vote_count!==official[0][2]||c.is_elected!==true||c.election_result!=='elected'||c.candidacy_status!=='qualified')return null;
 // Even a previously reviewed person ID cannot override conflicting official names.
 const name=exactName(row.name);
 if(!name||exactName(c.person_name)!==name||exactName(official[0][1])!==name)return null;
 if(row.personId&&c.person_id!==row.personId)return null;
 return c.person_id;
}
/** Static source maps are identity evidence, not proof that a candidacy
 * already exists in the current published database. Only a live verified
 * public candidacy may receive the current-election link in published mode. */
export function resolvePledgeProfileLink(input:{
 mode:'mock'|'published';staticPersonId?:string;historicalPersonId?:string;
 staticSynced:boolean;verifiedCurrentPersonId:string|null;
}):{personId:string|null;currentCandidacy:boolean} {
 if(input.mode==='mock')return {personId:input.staticPersonId??null,currentCandidacy:input.staticSynced&&Boolean(input.staticPersonId)};
 if(input.verifiedCurrentPersonId&&(!input.staticPersonId||input.verifiedCurrentPersonId===input.staticPersonId))return {personId:input.verifiedCurrentPersonId,currentCandidacy:true};
 return {personId:input.historicalPersonId??null,currentCandidacy:false};
}
