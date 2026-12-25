import test from 'node:test';
import assert from 'node:assert/strict';
import {validReviewedBillGroups,groupedReviewedLinks,type ReviewedPledgeLink,type ReviewedBillGroup,type ReviewedBill} from '../src/components/reviewedPledgeBillSchema.ts';
import data from '../src/data/reviewed-wu-pledge-evidence.json' with {type:'json'};
const base=data.links as ReviewedPledgeLink[];
const bills=base.filter((x):x is ReviewedBill=>x.kind==='bill');
test('reviewed exact projection includes 29 links and 20 bills, 2 proposer and 18 cosignatory',()=>{
 assert.equal(base.length,29);assert.equal(new Set(base.map(x=>x.id)).size,26);
 assert.equal(bills.length,20);assert.equal(bills.filter(x=>x.role==='proposer').length,2);
 assert(validReviewedBillGroups(base,data.groups as ReviewedBillGroup[]));
 const bad=structuredClone(base);Object.assign(bad.find(x=>x.kind==='bill')!,{role:'author'});
 assert(!validReviewedBillGroups(bad,data.groups as ReviewedBillGroup[]));
});
test('synthetic schema exercises grouped roles, no inferred merger/fulfillment and exact variant count',()=>{
 // Fictional UI/group test only; role mutation does not constitute source review
 const own=bills.filter(x=>x.role==='proposer');const a={...own[0],groupId:'fixture'},b={...own[1],groupId:'fixture',role:'cosignatory'} as ReviewedBill;
 const links=[a,b];
 const group:ReviewedBillGroup={id:'fixture',n:24,titleZh:'測試方案',titleEn:'Fixture drafts',type:'competing-variants',billIds:[a.id,b.id]};
 assert(validReviewedBillGroups(links,[group]));
 const entries=groupedReviewedLinks(24,links,[group]);
 assert.equal(entries.length,1);assert('variants' in entries[0]);assert.deepEqual(entries[0].variants.map(v=>[v.id,v.role]),[[a.id,'proposer'],[b.id,'cosignatory']]);
 assert.equal(groupedReviewedLinks(23,links,[group]).length,0);
 assert(!validReviewedBillGroups(links,[{...group,billIds:[a.id,a.id]}]));
 assert(!validReviewedBillGroups(links,[{...group,billIds:[a.id,'000000000000000']}]));
 assert(!validReviewedBillGroups(links,[{...group,n:23}]));
 assert(!validReviewedBillGroups(links,[group,group]));
 assert(!validReviewedBillGroups(links,[]));
 assert(!validReviewedBillGroups([a,{...b,roleSourcePage:0}],[group]));
 assert(!validReviewedBillGroups([a,{...b,roleSourceSha256:'unknown'}],[group]));
 assert(!validReviewedBillGroups([a,{...b,roleSourceUrl:'https://example.invalid'}],[group]));
 assert(!validReviewedBillGroups([a,{...b,printedDate:'2026-02-30'}],[group]));
 assert(!validReviewedBillGroups([a,{...b,statusDate:'2026-13-01'}],[group]));
 assert(!validReviewedBillGroups([a,{...b,printedDateSourcePage:0}],[group]));
 assert(!validReviewedBillGroups([a,{...b,printedDateSourceSha256:'0'.repeat(64)}],[group]));
 assert(!validReviewedBillGroups([a,{...b,printedDateSourceUrl:b.originalPdf+'#page=2'}],[group]));
 assert(!validReviewedBillGroups([a,{...b,sourceUrl:b.originalPdf+'#page=invalid'}],[group]));
});
