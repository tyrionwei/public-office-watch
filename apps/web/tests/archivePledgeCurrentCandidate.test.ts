import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveCurrentPledgeCandidate,resolvePledgeProfileLink} from '../src/lib/archivePledgeCurrentCandidate.ts';
import type {PublicCandidate} from '../src/types/publicViews';
const race='test-race',person='12345678-1234-1234-1234-123456789abc',row={name:'甲乙',ballot:2};
const base={race_id:race,person_id:person,person_name:'甲乙',candidate_no:'2',election_year:2026,vote_count:5000,is_elected:true,election_result:'elected',candidacy_status:'qualified'} as PublicCandidate;
const actual={source:'https://vote.cec.gov.tw/source',sha256:'x',rows:[[2,'甲乙',5000,10,true]] as [number,string,number,number,boolean][]};
test('new public candidacy links only on unique exact source, race, ballot, votes and result',()=>{
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base],actual),person);
 for(const candidate of [{...base,person_name:'同名異字'},{...base,race_id:'different'},{...base,vote_count:5001},{...base,person_id:''},{...base,is_elected:false},{...base,election_result:'pending'},{...base,candidate_no:'02'},{...base,candidacy_status:'unknown'}])assert.equal(resolveCurrentPledgeCandidate(row,race,[candidate],actual),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base,base],actual),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base],null),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base],{...actual,rows:[[2,'甲乙',5000,10,false]]}),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base],{...actual,rows:[[2,'不同',5000,10,true]]}),null);
});
test('reviewed historical identity may not be replaced with a different person by a current race',()=>{
 assert.equal(resolveCurrentPledgeCandidate({...row,personId:person},race,[base],actual),person);
 assert.equal(resolveCurrentPledgeCandidate({...row,personId:'99999999-1234-1234-1234-123456789abc'},race,[base],actual),null);
 assert.equal(resolveCurrentPledgeCandidate({...row,personId:person},race,[base],{...actual,rows:[[2,'其他姓名',5000,10,true]]}),null);
 assert.equal(resolveCurrentPledgeCandidate({...row,personId:person},race,[{...base,person_name:'其他姓名'}],actual),null);
});

test('fails closed on malformed official vote/identity or duplicate ballot',()=>{
 for(const v of [-1,Number.MAX_SAFE_INTEGER+1,1.5])assert.equal(resolveCurrentPledgeCandidate(row,race,[{...base,vote_count:v}],{...actual,rows:[[2,'甲乙',v,10,true]]}),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[{...base,election_year:2022}],actual),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[{...base,person_id:'definitely-not-a-uuid'}],actual),null);
 assert.equal(resolveCurrentPledgeCandidate(row,race,[base],{...actual,rows:[actual.rows[0],actual.rows[0]]}),null);
 assert.equal(resolveCurrentPledgeCandidate({...row,name:''},race,[{...base,person_name:' '}],{...actual,rows:[[2,'\t',5000,10,true]]}),null);
 assert.equal(resolveCurrentPledgeCandidate({...row,name:'',personId:person},race,[{...base,person_name:' '}],{...actual,rows:[[2,'\t',5000,10,true]]}),null);
});
test('published pledge links never claim a current candidacy from a static map alone',()=>{
 const current={mode:'published' as const,staticPersonId:person,staticSynced:true,verifiedCurrentPersonId:null};
 assert.deepEqual(resolvePledgeProfileLink(current),{personId:null,currentCandidacy:false});
 assert.deepEqual(resolvePledgeProfileLink({...current,verifiedCurrentPersonId:person}),{personId:person,currentCandidacy:true});
 assert.deepEqual(resolvePledgeProfileLink({...current,verifiedCurrentPersonId:'99999999-1234-1234-1234-123456789abc'}),{personId:null,currentCandidacy:false});
 const historical={...current,staticSynced:false,historicalPersonId:person};
 assert.deepEqual(resolvePledgeProfileLink(historical),{personId:person,currentCandidacy:false});
 assert.deepEqual(resolvePledgeProfileLink({...historical,verifiedCurrentPersonId:person}),{personId:person,currentCandidacy:true});
 assert.deepEqual(resolvePledgeProfileLink({...historical,verifiedCurrentPersonId:'99999999-1234-1234-1234-123456789abc'}),{personId:person,currentCandidacy:false});
 assert.deepEqual(resolvePledgeProfileLink({...current,mode:'mock'}),{personId:person,currentCandidacy:true});
 assert.deepEqual(resolvePledgeProfileLink({mode:'published',staticSynced:false,verifiedCurrentPersonId:person}),{personId:person,currentCandidacy:true});
});
