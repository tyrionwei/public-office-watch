export type ReviewedBillRole = 'proposer' | 'cosignatory';
export type ReviewedRelation = 'direct' | 'partial';
type LinkBase = {n:number;id:string;relation:ReviewedRelation;titleZh:string;titleEn:string;
  summaryZh:string;summaryEn:string;recordUrl:string;sourceUrl:string;sourceSha256:string;
  locatorZh:string;locatorEn:string};
export type ReviewedSpeech=LinkBase & {kind:'speech';date:string;timeStart:string;timeEnd:string;videoUrl:string;sourceIndex:string};
export type ReviewedBill=LinkBase & {kind:'bill';date:null;role:ReviewedBillRole;roleSourcePage:number;
  roleSourceUrl:string;roleSourceSha256:string;originalDoc:string;originalPdf:string;printedDate:string|null;
  status:string;statusDate:string;printedDateSourcePage:number;printedDateSourceUrl:string;printedDateSourceSha256:string;groupId?:string};
export type ReviewedPledgeLink=ReviewedSpeech|ReviewedBill;
export type ReviewedBillGroup={id:string;n:number;titleZh:string;titleEn:string;
  type:'related-variants'|'competing-variants';billIds:string[]};
const isBill=(l:ReviewedPledgeLink):l is ReviewedBill=>l.kind==='bill';
const sha=(s:string)=>/^[a-f0-9]{64}$/.test(s);
export const validCalendarDate=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const officialPdf=(url:string)=>/^https:\/\/ppg\.ly\.gov\.tw\/ppg\/download\/agenda1\/02\/pdf\/[0-9/]+\/LCEWA01_[0-9_]+\.pdf$/.test(url);
export function validReviewedBillGroups(links:readonly ReviewedPledgeLink[],groups:readonly ReviewedBillGroup[]):boolean {
 const pairs=new Set<string>(),ids=new Set<string>(),members=new Set<string>();
 for(const l of links){
  const pair=l.n+':'+l.id;if(pairs.has(pair)||!Number.isInteger(l.n)||l.n<1||l.n>30||!['direct','partial'].includes(l.relation))return false;
  pairs.add(pair);
  if(isBill(l)&&(!['proposer','cosignatory'].includes(l.role)||!/^\d{15}$/.test(l.id)
   ||l.date!==null||!Number.isInteger(l.roleSourcePage)||l.roleSourcePage<1||!officialPdf(l.originalPdf)
   ||l.recordUrl!=='https://ppg.ly.gov.tw/ppg/bills/'+l.id+'/details'||l.roleSourceUrl!==l.originalPdf+'#page='+l.roleSourcePage||!sha(l.roleSourceSha256)||!sha(l.sourceSha256)||!(l.sourceUrl===l.originalDoc||(l.sourceUrl.startsWith(l.originalPdf+'#page=')&&l.sourceSha256===l.roleSourceSha256&&/^[1-9][0-9]*$/.test(l.sourceUrl.slice(l.originalPdf.length+6))))
   ||(!validCalendarDate(l.printedDate))||!validCalendarDate(l.statusDate)||!Number.isInteger(l.printedDateSourcePage)||l.printedDateSourcePage<1||l.printedDateSourceUrl!==l.originalPdf+'#page='+l.printedDateSourcePage||l.printedDateSourceSha256!==l.roleSourceSha256||!sha(l.printedDateSourceSha256)))return false;
 }
 for(const g of groups){
  if(!g.id||ids.has(g.id)||!g.titleZh||!g.titleEn||!['related-variants','competing-variants'].includes(g.type)
   ||!Array.isArray(g.billIds)||g.billIds.length<2||new Set(g.billIds).size!==g.billIds.length)return false;
  ids.add(g.id);
  for(const id of g.billIds){
   const pair=g.n+':'+id,l=links.find(x=>x.n===g.n&&x.id===id);
   if(members.has(pair)||!l||l.kind!=='bill'||l.groupId!==g.id)return false;members.add(pair);
  }
 }
 return links.every(l=>!isBill(l)||!l.groupId||members.has(l.n+':'+l.id));
}
export type ReviewedLinkGroup={key:string;link:ReviewedPledgeLink}|{key:string;group:ReviewedBillGroup;variants:ReviewedBill[]};
export function groupedReviewedLinks(ordinal:number,links:readonly ReviewedPledgeLink[],groups:readonly ReviewedBillGroup[]):ReviewedLinkGroup[]{
 return links.filter(l=>l.n===ordinal).flatMap<ReviewedLinkGroup>(l=>{
  if(!isBill(l)||!l.groupId)return [{key:l.id,link:l}];
  const g=groups.find(g=>g.id===l.groupId&&g.n===ordinal);
  if(!g||g.billIds[0]!==l.id)return [];
  return [{key:g.id,group:g,variants:g.billIds.map(id=>links.find(x=>x.n===ordinal&&x.id===id)! as ReviewedBill)}];
 });
}
