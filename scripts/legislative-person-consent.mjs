import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Personnel confirmations are counted per nominee, not per sitting or ballot sheet.
// Published official dossiers can be reproduced from the same reviewed inputs as the profile builder.
const F = 'targeted-originals';
const DIGESTS = {
  13:['4f53f038ecd349f54b81962926a1da6408d1f3a67031da276b90c0baa56d2dca','d2af4ee377153aa552896d4a393ce30b0379706025363f404415fd11b89526f1'],
  14:['702fd4c5dbfeba87c6fb95df6474a00356860728a42e87f9e3b339d4b54e5caf','dc02ffa1069690bd76de70a3e24db0e7aefcac28c447e590f2fb952ff75c4979'],
  18:['d79c9535daa0499abe5d4e9bc870d57f9dfb1fed4b2cd010b2bfddbfc0368030','0ead1c1980bc8c32f610dc298eff5ccfc537bf913c624a2eef676d000bd2ebce']
};
function bytes(file,sha) {const b=fs.readFileSync(file);assert.equal(createHash('sha256').update(b).digest('hex'),sha,file);return b;}
const json=(file,sha)=>JSON.parse(bytes(file,sha).toString('utf8').replace(/^\uFEFF/,''));
const routes={13:['2024-12-17',9,112],14:['2024-12-24',7,113],18:['2025-01-17',4,113]};
const keys=['agree','disagree','invalid'];
export function personConsentDossiers(dir, roster,canonical){
 const members=new Map(roster.map(p=>[canonical(p.name).toLowerCase(),p.name]));
 const names=[...members.keys()].sort((a,b)=>b.length-a.length);
 const result=[];
 const append=(session,meeting,date,h,source,sha)=>{
   assert.deepEqual(h.counts.map((v,i)=>h.cast.filter(c=>c.choice===keys[i]).length),h.counts,h.nominee);
   assert.equal(new Set(h.cast.map(c=>c.name)).size,h.cast.length,'Duplicate elector '+h.nominee);
   result.push({id:'personnel:'+date+':'+h.nominee,session,meeting,date,office:h.office,nominee:h.nominee,cast:h.cast,counts:h.counts,officialMinutes:source,sha256:sha});
 };
 for(const [k,[d,num,turnout]] of Object.entries(routes)){
   const folder=path.join(dir,'ly-11-02-20261207-supplement',F), prefix=path.join(folder,'minutes'+k);
   const [sha,txtSha]=DIGESTS[k];bytes(prefix+'.pdf',sha);
   const pdf=json(prefix+'.review.json',txtSha);assert.equal(pdf.sha256,sha);
   const processed=[];
   let h=null,choice=null,remaining=0;
   for(const p of pdf.pages) for(const line of p.text.split(/\r?\n/).slice(2)){
     let m=/^((?:考試院|考試委員|司法院|公平交易委員會).{0,19}?)被提名人([^，。、：；]{2,30})$/.exec(line);
     if(m){assert.equal(remaining,0);assert(!h||h.counts.length===3,'Missing choices');h={office:m[1],nominee:m[2],counts:[],cast:[]};processed.push(h);choice=null;continue;}
     m=/^(同意者|不同意者|無效票者)[：:]\s*(\d+)\s*人$/.exec(line);
     if(m&&h){assert.equal(remaining,0);const idx=['同意者','不同意者','無效票者'].indexOf(m[1]);assert.equal(idx,h.counts.length);choice=keys[idx];remaining=Number(m[2]);h.counts.push(remaining);continue;}
     if(!remaining)continue;
     let text=canonical(line).toLowerCase();
     while(text){const matches=names.filter(s=>text.startsWith(s));assert.equal(matches.length,1,'Unparsed/nonunique printed name: '+line+' / '+text); const a=matches[0];h.cast.push({name:members.get(a),choice,page:p.page});text=text.slice(a.length);assert(--remaining>=0,'Too many named electors');}
   }
   assert.equal(processed.length,num);assert.equal(remaining,0);for(const x of processed){assert.equal(x.counts.reduce((a,b)=>a+b,0),turnout);append(2,Number(k),d,x,pdf.url,sha);}
 }
 const dir3=path.join(dir,'ly-11-03-20261207-supplement',F), sha='ca869e58b92771176c2ba2bca5ab0f120640b377b2cbe11d4b59dfbfe269a722';
 bytes(path.join(dir3,'consent.pdf'),sha);
 const pdf=json(path.join(dir3,'consent.review.json'),'20a37d8bbec0ebe0c347e63df9d076e59c6673fabf295e853b027ab7be3cdeb7');
 const verified=json(path.join(dir3,'named-consent-20250725.review.json'),'4226a7becf47091a6043e44b6d14ed71f183f2f15e25e30b2da4204c209ea4ad');
 assert.equal(pdf.sha256,sha);assert.equal(verified.sourceSha256,sha);assert.equal(pdf.url,verified.sourceUrl);
 const personal=new Map();let voter=null;
 for(const p of pdf.pages) for(const line of p.text.split(/\r?\n/)){
   let m=/^(.{2,55}?)委員同意權票[：:]$/.exec(line);
   if(m){voter=members.get(canonical(m[1]).toLowerCase());assert(voter,'Unresolved voter '+line);assert(!personal.has(voter));personal.set(voter,[]);continue;}
   m=/^(蔡秋明|蘇素娥|蕭文生|鄭純惠|林麗瑩|陳慈陽|詹鎮榮)\s+(同意|不同意|無效票)$/.exec(line);if(m){assert(voter);personal.get(voter).push({nominee:m[1],choice:{同意:'agree',不同意:'disagree',無效票:'invalid'}[m[2]],page:p.page});}
 }
 assert.equal(personal.size,110);assert.equal(verified.voters.length,110);
 for(const row of verified.voters){const nm=members.get(canonical(row.name).toLowerCase());const got=personal.get(nm);assert.equal(got?.length,7,nm);assert.deepEqual(got.map(({nominee,choice})=>[nominee,choice]),row.votes.map(({nominee,choice})=>[nominee,choice]),nm);}
 for (const [i,x] of verified.results.entries()){
   const cast=[];for(const [name,votes] of personal){const v=votes.find(v=>v.nominee===x.name);assert(v);cast.push({name,choice:v.choice,page:v.page});}
   append(3,22,verified.date,{office:['司法院大法官並為院長','司法院大法官並為副院長'][i]??'司法院大法官',nominee:x.name,counts:x.counts,cast},pdf.url,sha);
 }
 assert.equal(result.length,27);assert.equal(result.reduce((a,x)=>a+x.cast.length,0),3021);
 return result;
}

const catalogLines=[
 '183f51572eb24c52bd7ff6c4f580fac127d69c5700b45981c2fd1e3be5604b5a',
 '5d3f7b6741bc272acec071536decfe7bd419649aaa3d26fa48691495e3e07376',
 '8a85d8e1fdec55d7d01ad752d329479a6974bff84616921f77c5ac819f2d46a8',
 'ab601c9dc1a8b11908558b897a8a3dd7661f7265c3f0853b71df4895d74c507d',
 '01de13060c31e9e2095d2f1ab3d1a57918ca6a30c19ab0b69f1aceeb49645b1f'
];
const sessions=[[],['1131217','1131224','1140117'],['1140725'],['1140930','1141107'],['1150313','1150505','1150703']];
export function verifyConsentInventory(dir, dossiers, six){
 const report={};
 for(let n=1;n<=5;n++){
  const folder=path.join(dir,'ly-11-0'+n+'-20261207-supplement');
  const b=bytes(path.join(folder,n===5?'gazette-from-xls.review.jsonl':'gazette-index.review.jsonl'),catalogLines[n-1]);
  const rows=b.toString('utf8').trim().split(/\r?\n/).map(x=>JSON.parse(x));
  assert.equal(rows.length,[854,816,832,670,825][n-1]);assert(rows.every(r=>r.sourceSha256===rows[0].sourceSha256&&r.row.term==='11'&&+r.row.sessionPeriod===n));
  bytes(path.join(folder,n===5?'gazette-1105.xls':'gazette.raw'),rows[0].sourceSha256);
  const cats=rows.map(x=>x.row).filter(r=>+r.agendaType===9||(/提名|人事同意權|同意權行使/.test(r.subject)&&/─[^─]*(?:不同意|同意.*為.*委員)/.test(r.subject)));
  const procedural=cats.filter(r=>/^(審計長列席報告|本院民進黨黨團針對.*復議)/.test(r.subject));
  assert.equal(procedural.length,[0,2,0,0,1][n-1]);
  const nominations=cats.filter(r=>!procedural.includes(r));
  assert.deepEqual(nominations.map(r=>r.meetingDate).sort(),sessions[n-1]);
  const events=dossiers.filter(x=>+x.session===n);
  const dates=[...new Set(events.map(x=>{const a=x.date.replace(/[-/]/g,'');return String(+a.slice(0,4)-1911)+a.slice(4);}))].sort();
  assert.deepEqual(dates,sessions[n-1]);assert.equal(events.length,[0,20,7,5,11][n-1]);
  report[n]={status:'reviewed',unit:'nominee',nominees:events.length,meetings:dates.length,source:'https://data.ly.gov.tw/odw/getds.action?id=41'};
 }
 const s6=six.consentPaperBallots;assert.equal(six.officialMinutes.length,8);
 assert.deepEqual([...new Set(six.officialMinutes.map(x=>x.sitting))].sort((a,b)=>a-b),[1,2,3,4,5,6,7,8]);assert(s6.every(x=>x.sitting>=1&&x.sitting<=8));
 assert.equal(s6.length,27);report[6]={status:'reviewed',unit:'nominee',nominees:s6.length,meetings:new Set(s6.map(x=>x.sitting)).size,throughMeeting:8,source:s6[0].source.split('#')[0]};
 return report;
}
