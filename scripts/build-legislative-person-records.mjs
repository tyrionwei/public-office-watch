import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {personConsentDossiers,verifyConsentInventory} from './legislative-person-consent.mjs';
import { gunzipSync } from 'node:zlib';
import {applyVerifiedLegislativeSupplements} from './legislative-person-coverage.mjs';

// Usage: node scripts/build-legislative-person-records.mjs <reviewed local-data dir> <session 6 gzip> <output directory> <audit file>
const [reviewDir, session6Path, out, auditPath] = process.argv.slice(2);
if (!reviewDir || !session6Path || !out || !auditPath) throw Error('Provide reviewed directory, S6 gzip, output directory and audit file');
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const old = (p) => path.join(reviewDir, p);
const base = (p) => old('ly-11-denominator-audit-20261207/' + p);
const date = (s) => {
  if (!s) return undefined;
  const m = /^(\d{3,4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  assert(m, 'Invalid date: ' + s);
  return [Number(m[1]) + (m[1].length === 3 ? 1911 : 0), m[2].padStart(2,'0'), m[3].padStart(2,'0')].join('-');
};
const canonical = (s) => s.normalize('NFKC').replace(/[\s·‧・.]/g,'').replaceAll('鳯','鳳').replaceAll('寳','寶');
const evidence = read(base('term11-person-plenary-evidence.review.json'));
const roster = evidence.members;
const chair = read(base('term11-profile-identity-addendum.review.json'));
const official = {
  roster:'https://www.ly.gov.tw/Pages/List.aspx?nodeid=109',
  yu:'https://www.ly.gov.tw/Pages/List.aspx?nodeid=46825',
  preparatory:'https://ppg.ly.gov.tw/ppg/sittings/2024013195/details?meetingDate=113%2F02%2F01',
};
roster.push({name:'游錫堃',start:'2024/02/01',end:'2024/02/02',powPersonId:'bbdf2a81-0495-4bbc-973c-a37b9386c092'});
const byId = new Map(), byName = new Map();
for (const member of roster) {
  const {name,start,end} = member;
  const personId = member.powPersonId ?? (name === chair.name ? chair.powPersonId : null);
  assert.match(personId ?? '', /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert(!byId.has(personId) && !byName.has(canonical(name)));
  const p = {term:11,personId,name,tenure:{start:date(start),end:date(end)??null,source:name==='游錫堃'?official.yu:name===chair.name?chair.officialSource:official.roster},sessions:{}};
  byId.set(personId,p);byName.set(canonical(name),p);
}
assert.equal(byId.size,123);
assert.equal(roster.filter(m=>m.end).length,10);
const qualifies = (p, d, time) => p.tenure.start <= d && (!p.tenure.end || d < p.tenure.end)
  && !(p.name==='許忠信' && d==='2026-04-22' && (!time || time.slice(0,5)<'11:30'));
const reviewedAliases = new Map([['伍麗華','伍麗華Saidhai‧Tahovecahe'],['鄭天財','鄭天財 Sra Kacaw']]);
const lookup = (name) => byName.get(canonical(reviewedAliases.get(name)??name));
const stats = {}; const rejected = []; const observed = new Set();
const windowBySession = new Map();
function addEvent(n,category,key,dates,time,verified=true) {
  const sk=String(n), normalized=dates.map(d=>date(d)).filter(Boolean);
  assert(normalized.length>0,'Missing denominator date: '+key);
  if(!windowBySession.has(sk))windowBySession.set(sk,{attendance:new Map(),votes:new Map(),consentVotes:new Map()});
  const map=windowBySession.get(sk)[category];
  const record={dates:normalized,time,verified};
  if(map.has(key)) assert.deepEqual(map.get(key),record,'Conflicting denominator event '+key);
  else map.set(key,record);
}
for(const r of evidence.attendanceMeetingSource){
  const verified = Boolean(r.officialMinutes && /^[a-f0-9]{64}$/.test(r.sha256??'') && !r.problems?.length);
  addEvent(r.session,'attendance',r.meeting,r.dates,undefined,verified);
}
const empty = () => ({attendance:[],votes:[],consentVotes:[],oral:[],written:[]});
const stat = (n,key) => (stats[n] ??= {})[key]=(stats[n][key]??0)+1;
const sourceValid = (s) => {
  try {const u = new URL(s); return u.protocol==='https:' && /(^|\.)ly\.gov\.tw$/i.test(u.hostname) && !u.username && !u.password;}
  catch {return false;}
};
function insert(person,n,category,record,recordKey) {
  if (!person || !sourceValid(record.source)) {
    rejected.push({person:person?.name,session:n,category,recordKey,cause:!person?'person_not_mapped':'invalid_source'});return;
  }
  if (record.date && !qualifies(person,record.date,record.time)) {
    rejected.push({person:person.name,session:n,category,recordKey,date:record.date,cause:'outside_verified_tenure'});return;
  }
  if (record.dates?.length && !record.dates.some(d=>qualifies(person,d))) {
    rejected.push({person:person.name,session:n,category,recordKey,cause:'no_eligible_day'});return;
  }
  const key=[person.personId,n,category,recordKey].join(':');
  assert(!observed.has(key),'Duplicate '+key);
  observed.add(key);
  if (!sourceValid(record.reply)) delete record.reply;
  if (!sourceValid(record.video)) delete record.video;
  (person.sessions[n] ??= empty())[category].push(record); stat(n,category);
}
const you=lookup('游錫堃');
you.preparatory=[{title:'第 11 屆預備會議（報到、宣誓及正副院長選舉）',date:'2024-02-01',status:'present',source:official.preparatory}];
const sourceProfiles=old('legislative-profile-v1');
for(const f of fs.readdirSync(sourceProfiles).filter(f=>f!=='index.json'&&f.endsWith('.json'))){
  const v=read(path.join(sourceProfiles,f)); const p=byId.get(v.personId);
  assert(p, 'Unknown shard '+f);
  for(const [n,s] of Object.entries(v.sessions)){
    for(const x of s.attendance??[]){
      const dates=(x.days??[]).map(y=>date(typeof y==='string'?y:y.date)).filter(Boolean);
      const boundary=dates.some(d=>!qualifies(p,d)) && dates.some(d=>qualifies(p,d));
      insert(p,n,'attendance',{title:boundary?'院會名冊（含在任及非在任日期；不能拆算逐日出席）':'院會出席名冊',meeting:x.meeting,dates,status:x.status,source:x.source},x.meeting);
    }
    for(const x of s.votes??[]){
      addEvent(n,'votes',x.id,[x.date],x.time);
      const choice=['yes','no','abstain'][x.choice];
      if (!choice) {rejected.push({person:p.name,session:n,category:'votes',recordKey:x.id,cause:'unknown_choice'});continue;}
      insert(p,n,'votes',{title:x.title,date:date(x.date),time:x.time,meeting:x.meeting,choice,source:x.source,video:x.video},x.id);
    }
    for(const [i,x] of (s.oral??[]).entries()){
      const source=x.source??x.video;
      insert(p,n,'oral',{title:'院會口頭質詢',date:date(x.date),meeting:x.meeting,source,video:x.video},x.videoKind==='clip'&&x.video?x.video:[source,x.date,i].join(':'));
    }
  }
}
const paperChoice={agree:'consent',disagree:'reject',invalid:'invalid',consent:'consent',reject:'reject'};
const consentDossiers=personConsentDossiers(reviewDir,roster,canonical);
for(const day of ['20250930','20251107','20260313','20260505','20260703']){
  const data=read(base('paper-ballot-'+day+'-verified.review.json'));
  for(const x of [].concat(data)){
    const counts=x.counts??[x.agree,x.disagree,x.invalid];
    assert.deepEqual(['consent','reject','invalid'].map(ch=>x.cast.filter(row=>paperChoice[row.choice]===ch).length),counts,'Official totals '+x.id);
    // Keep ballot grouping IDs internal; the profile displays the public office name.
    const office=x.office??(x.instrumentGroup==='cec-seven-nominations-same-session'?'中央選舉委員會':undefined);
    assert(office,'Missing public office label '+x.id);
    consentDossiers.push({...x,office});
  }
}
for(const x of consentDossiers) {
    addEvent(x.session,'consentVotes',x.id,[x.date]);
    for(const row of x.cast??[]) {
    const byOfficialName=lookup(row.name??row.rawName);
    const p=row.powPersonId?byId.get(row.powPersonId):byOfficialName;
    if (!p||p!==byOfficialName||!paperChoice[row.choice]) {rejected.push({session:x.session,category:'consentVotes',name:row.name,recordKey:x.id,cause:'paper_ballot_identity_or_choice_unconfirmed'});continue;}
    insert(p,x.session,'consentVotes',{meeting:x.meeting,title:[x.office??'同意權',x.nominee].join('｜'),date:date(x.date),choice:paperChoice[row.choice],source:row.page&&x.sha256?x.officialMinutes+'#page='+row.page:(x.officialMinutes??x.sourceResult??row.source)},x.id);
  }
}
const written = (n,x,name,d,source,reply,topic,key,meeting) => {
  insert(lookup(name),n,'written',{title:topic?'書面質詢｜'+topic:'院會書面質詢',date:date(d),meeting,source,reply,status:reply?'paired':'registered_only'},key);
};
const wDir = (n) => 'ly-11-0'+n+'-20261207-supplement/';
for(const x of read(old(wDir(1)+'targeted-originals/written-question-and-reply-pairs.review.json')).rows) {
  if(x.status==='paired_original_and_official_reply'&&x.result?.reply?.replyUrl) written(1,x,x.name,x.date,x.result.original.sourceUrl,x.result.reply.replyUrl,x.result.originalTopic,x.result.reply.replyUrl+'|'+x.name+'|'+x.date,x.meeting);
}
for(const x of read(old(wDir(2)+'targeted-originals/written-question-and-reply-pairs.review.json')).records) {
  if(x.reply?.url&&x.questionSource?.url) written(2,x,x.nameInMinutes,x.date,x.questionSource.url,x.reply.url,undefined,x.reply.url+'|'+x.nameInMinutes+'|'+x.date,x.meeting);
}
for(const x of read(old(wDir(3)+'targeted-originals/registered-written-question-pairs.review.json')).pairs) {
  if(x.replyUrl) written(3,x,x.name,x.day,x.questionUrl,x.replyUrl,undefined,x.registrationRow);
}
for(const x of read(old(wDir(4)+'oral-closeout/written-reply-reconciliation.review.json')).rows) {
  if(x.reply?.url) written(4,x,x.name,x.date,x.questionUrl,x.reply.url,x.topicAnchor,x.registerRow);
}
for(const x of fs.readFileSync(old(wDir(5)+'written-closeout/submission-and-reply-closeout.review.jsonl'),'utf8').trim().split(/\r?\n/).map(JSON.parse)) {
  if(x.reply?.url) written(5,x,x.name,x.date,x.question.url,x.reply.url,x.reply.subjectForAudit,x.sourceRegisterRow);
}
assert.deepEqual([1,2,3,4,5].map(n=>stats[n].written),[42,25,22,28,27]);
for(const x of read(base('term11-written-question-exceptions.review.json'))){
  written(x.session,x,x.name,x.date,x.questionSource,undefined,undefined,'exception|'+x.name+'|'+x.date);
}
assert.deepEqual([1,2,3,4,5].map(n=>stats[n].written),[47,27,25,28,30]);
// Supplemental printed original outside the 157 registered-item reconciliation.
// A shared dispatch number is not a unique key. Do not use this reply for the April 28 registration.
const may26Original='https://ppg.ly.gov.tw/ppg/PublicationBulletinDetail/download/communique1/final/pdf/115/41/LCIDC01_1154101_00005.pdf#page=45';
const may26Reply='https://ppg.ly.gov.tw/ppg/SittingRelatedDocumentQuestionsEyReply/download/agenda1/02/pdf/11/05/16/LCEWA01_110516_00076.pdf#page=3';
const chenWritten=lookup('陳素月').sessions[5].written;
assert.equal(chenWritten.filter(x=>x.date==='2026-04-28'&&x.status==='registered_only'&&!x.reply).length,1);
assert(!chenWritten.some(x=>x.date==='2026-05-26'||x.reply===may26Reply));
written(5,null,'陳素月','2026-05-26',may26Original,may26Reply,'教育部 AI 人才方舟計畫','1150702291/30|陳素月|2026-05-26',11);
assert.equal(stats[5].written,31);
const six=JSON.parse(gunzipSync(fs.readFileSync(session6Path)));
const consentCoverage=verifyConsentInventory(reviewDir,consentDossiers,six);
const sixSittings = new Map(six.persons[0].attendance.map(a=>[a.sitting,a.dates]));
assert.equal(sixSittings.size,8);
for(const [n,days] of sixSittings){
  const src=six.officialMinutes.find(x=>x.sitting===n);
  assert(src?.source && /^[a-f0-9]{64}$/.test(src.sha256??''),'Unverified S6 original');
  addEvent(6,'attendance',n,days);
}
for(const x of six.rollCalls)addEvent(6,'votes',[x.sitting,x.appendixNumber].join(':'),x.date?[x.date]:sixSittings.get(x.sitting),x.time);
for(const x of six.consentPaperBallots)addEvent(6,'consentVotes',[x.sitting,x.appendixNumber].join(':'),[x.date],x.time);
for(const x of six.consentPaperBallots){
  assert.equal(Object.values(x.votes).flat().length,x.reportedParticipants);
  for(const [choice,names] of Object.entries(x.votes)){
    const ids=names.map(name=>lookup(name)?.personId);
    assert(ids.every(Boolean));assert.deepEqual(ids.sort(),[...x.personIdsByChoice[choice]].sort(),'S6 printed voter / POW ID mismatch '+x.nominee);
  }
}
for(const x of six.persons) {
  const p=byId.get(x.powPersonId); assert(p&&canonical(p.name)===canonical(x.officialName));
  for(const a of x.attendance) insert(p,6,'attendance',{title:'院會出席名冊',status:a.status,meeting:a.sitting,dates:a.dates,source:a.source},a.sitting);
}
for(const [key,category] of [['rollCalls','votes'],['consentPaperBallots','consentVotes']]){
  for(const v of six[key]) for(const [choice,ids] of Object.entries(v.personIdsByChoice)) for(const id of ids) {
    insert(byId.get(id),6,category,{title:v.title,source:v.source,date:v.date,time:v.time,meeting:v.sitting,choice},[v.sitting,v.appendixNumber].join(':'));
  }
}
for(const v of six.oralQuestions){
  assert.equal(lookup(v.officialName)?.personId,v.powPersonId);
  insert(byId.get(v.powPersonId),6,'oral',{title:v.topic+'｜口頭質詢',source:v.minutes,date:v.date,meeting:v.sitting,video:v.ivod},v.ivodId);
}
for(const v of six.writtenQuestionIndex){
  assert.equal(lookup(v.officialName)?.personId,v.powPersonId);
  insert(byId.get(v.powPersonId),6,'written',{title:v.kind+'｜質詢登記',source:v.minutes,meeting:v.sitting,status:'registered_only'},[v.sitting,v.powPersonId,v.kind].join(':'));
}
assert.deepEqual(stats[6],{attendance:904,votes:3050,consentVotes:2970,oral:94,written:8});
const targetedSupplementCoverage=applyVerifiedLegislativeSupplements({lookup,insert,stats,profiles:[...byId.values()]});
const boundary=lookup('李貞秀').sessions[5].attendance.find(v=>v.meeting===6);
assert(boundary?.title.includes('不能拆算')&&boundary.dates.includes('2026-04-14'));
assert(!lookup('許忠信').sessions[5].attendance.some(v=>v.meeting<8));
assert(!lookup('游錫堃').sessions[1]);
assert(![...byId.values()].some(p=>p.sessions[6]?.attendance.some(v=>v.meeting>8)));
for (const p of byId.values()) for (const session of Object.values(p.sessions)) for(const [category,items] of Object.entries(session)) {
  if(category==='attendance'||category==='votes'||category==='consentVotes'||category==='oral'||category==='written'){
    items.sort((a,b)=>String(b.date??b.dates?.[0]??'').localeCompare(String(a.date??a.dates?.[0]??''))||(b.meeting??0)-(a.meeting??0));
  }
}
// Count a shared roster once. An undated multi-day vote is comparable
// only if eligibility is the same across all its possible dates.
const reviewByName = new Map(roster.map(m=>[m.name,m.sessions]));
for(const profile of byId.values()){
  for(const [n,events] of windowBySession){
    const reviewed=reviewByName.get(profile.name)?.[n];
    const applicable=[...events.attendance.values()].filter(v=>v.dates.some(d=>qualifies(profile,d)));
    const eligibleSittings=applicable.length;
    const counted={attendance:applicable.every(v=>v.verified)?eligibleSittings:null};
    for(const cat of ['votes','consentVotes']){
      let total=0;let ambiguous=false;
      for(const {dates,time} of events[cat].values()){
        const allowed=dates.filter(d=>qualifies(profile,d,time)).length;
        if(allowed===dates.length)total++;
        else if(allowed>0)ambiguous=true;
        else if(profile.name==='許忠信'&&dates.includes('2026-04-22')&&!time)ambiguous=true;
      }
      counted[cat]=ambiguous?null:total;
    }
    if(reviewed){
      assert.equal(eligibleSittings,reviewed.meetings.length,profile.name+' attendance session '+n);
      if(counted.votes!==null)assert.equal(counted.votes,reviewed.agendaRollCallsInTerm,profile.name+' votes session '+n);
    }
    if(!eligibleSittings&&!counted.votes&&!counted.consentVotes&&!profile.sessions[n])continue;
    // Legacy personal rows are not an independent complete case inventory.
    // Keep the source-linked rows but withhold ratios until both coverage and eligibility are reviewed.
    counted.votes=null;
    const session=profile.sessions[n]??=empty();
    for(const cat of ['attendance','votes','consentVotes']){
      const participated=cat==='attendance'?session[cat].filter(row=>row.status==='present').length:session[cat].length;
      assert(counted[cat]===null||participated<=counted[cat], profile.name+' '+cat+' '+n);
    }
    session.consentCoverage=consentCoverage[n]??{status:'incomplete',unit:'nominee'};
    if(session.consentCoverage.status!=='reviewed')counted.consentVotes=null;
    session.eligible=counted;
    session.voteCoverage={status:'incomplete'};
  }
}
const huang=lookup('黃仁');
assert.deepEqual(huang.sessions[6].eligible,{attendance:8,votes:null,consentVotes:27});
assert.equal(huang.sessions[6].votes.length,26);
assert(!you.sessions[1]);
assert.notEqual(lookup('許忠信').sessions[5].eligible.attendance,23);
assert.notEqual(lookup('李貞秀').sessions[5].eligible.attendance,23);
fs.mkdirSync(out,{recursive:true});
const sizes=[];
for(const [id,p] of byId) {
  const json=JSON.stringify(p);
  fs.writeFileSync(path.join(out,id+'.json'),json);
  sizes.push(Buffer.byteLength(json));
}
fs.writeFileSync(path.join(out,'index.json'),JSON.stringify([...byId.keys()].sort()));
fs.writeFileSync(auditPath,JSON.stringify({people:byId.size,countsBySession:stats,targetedSupplementCoverage,consentCoverage,consentDossiers:consentDossiers.map(x=>({session:x.session,date:x.date,nominee:x.nominee,source:x.officialMinutes??x.sourceResult,sha256:x.sha256,individualVotes:x.cast?.length})),rejected,s6Sources:six.officialMinutes,largestShardBytes:Math.max(...sizes),scope:'個別立委的可追溯會次紀錄；不計曝光率或出席率，不把跨日名單拆成逐日，更不把未列名視為缺席。第6會期僅第1–8次。'},null,2));
console.log(JSON.stringify({people:byId.size,countsBySession:stats,rejected:rejected.length,largestShardBytes:Math.max(...sizes)}));
