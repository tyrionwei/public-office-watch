/** A presentation contract, not an approval or authorization mechanism.
 * The intake/review workflow must select this person's orders from THIS court's
 * main disposition before creating judgmentDisposition; never copy the full case.
 */
export type LegalPersonContext = { claimId?: string | null; personId: string | null; sourceUrl: string | null };
export type DispositionResult = 'guilty' | 'acquitted' | 'mixed' | 'unknown';

type DispositionAction = 'revised' | 'dismissed' | null;
export type LegalJudgmentBasis = {
  sourceUrl: string;
  caseNumber: string;
  judgmentDate: string;
  text: string;
};
type ReviewedDisposition = {
  text: string;
  result: DispositionResult;
  requiresReview: boolean;
  action: DispositionAction;
  basis: LegalJudgmentBasis | null;
};

const acquittalStages = [
  'acquitted_final', 'criminal_acquittal_final',
  'acquitted_non_final', 'criminal_acquittal_non_final',
];
const verdicts = new Set<string>(['guilty', 'acquitted', 'mixed', 'unknown']);
const horizontalSpace = /[\t \u3000]/gu;
const sectionNumber = /^(?:[壹貳參肆伍陸柒捌玖拾一二三四五六七八九十\d]+[、.．:：)）])/u;

function compactHeading(line: string) {
  return line.replace(horizontalSpace, '').replace(sectionNumber, '');
}
function isReasonHeading(line: string) {
  return /^(?:事實(?:及理由|與理由|理由|摘要)?|(?:簡要)?犯罪事實|(?:判決)?理由(?:要旨|摘要)?)(?:如下)?(?:[:：]|$)/u.test(compactHeading(line));
}
function isDocumentFooter(line: string) {
  return /^(?:附表|附件|中華民國)/u.test(compactHeading(line));
}

/** Isolate the court's main-disposition section for PRIVATE intake/review.
 * This returns the entire section, potentially containing multiple people; it
 * does NOT match a person, infer a verdict, or approve anything for publication.
 * Unrecognized/ambiguous section boundaries return null instead of scanning the
 * facts/reasons for a replacement outcome. No OCR or network access is performed.
 */
export function extractJudgmentMainText(documentText: string): string | null {
  if (!documentText || documentText.length > 1_000_000) return null;
  const lines = documentText.replace(/^\uFEFF/u, '').replace(/\r\n?/gu, '\n').split('\n');
  const selected: string[] = [];
  let found = false;
  for (const line of lines) {
    const heading = compactHeading(line.trim());
    const main = /^(?:(?:本院)?判決)?主文(?:[:：](.*))?$/u.exec(heading);
    if (!found) {
      // A quoted earlier judgment inside the reasons is not this court's main.
      if (isReasonHeading(line)) return null;
      if (!main) continue;
      found = true;
      // Preserve source spelling and spaces; only discard the heading itself.
      if (main[1]) selected.push(line.slice(line.indexOf('文', line.indexOf('主')) + 1).replace(/^[\t \u3000]*[:：]/u, ''));
      continue;
    }
    if (main) return null; // concatenated decisions / ambiguous multiple headings
    if (isReasonHeading(line) || isDocumentFooter(line)) break;
    // Flattened or malformed headings are not safe boundaries to guess around.
    if (/(?:事\s*實\s*[及與]\s*理\s*由|犯\s*罪\s*事\s*實)/u.test(line)) return null;
    selected.push(line);
  }
  const text = selected.join('\n').trim();
  return found && text ? text : null;
}

function isHttpsSource(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && Boolean(url.hostname) && !url.username && !url.password;
  } catch { return false; }
}

function actionComparisonText(text: string) {
  // Only join the exact forward action when 駁回 ends that disposition clause.
  // A line such as `被告甲上訴\n駁回被告乙之上訴` must remain two clauses.
  return text.replace(
    /上[\t \u3000\r\n]*訴[\t \u3000\r\n]*駁[\t \u3000\r\n]*回(?=[\t \u3000]*(?:[。；;,，]|$))/gu,
    '上訴駁回',
  );
}

function hasDismissal(text: string) {
  return /(?:駁回[^。；\n]*上訴|上訴[^。；\n]*駁回)/u.test(text);
}

function dispositionClauses(text: string) {
  const clauses: string[] = [];
  let current = '';
  const parenthesisStack: string[] = [];
  for (const character of text) {
    if (character === '（') parenthesisStack.push('）');
    else if (character === '(') parenthesisStack.push(')');
    else if (character === '）' || character === ')') {
      if (parenthesisStack.pop() !== character) return [];
    }
    current += character;
    if (parenthesisStack.length === 0 && /[。；;,，\n]/u.test(character)) {
      clauses.push(current.slice(0, -1));
      current = '';
    }
  }
  if (parenthesisStack.length) return [];
  if (current) clauses.push(current);
  return clauses;
}

function hasScopedDismissal(text: string, personScopeQuote: string) {
  return dispositionClauses(actionComparisonText(text))
    .some(clause => clause.includes(personScopeQuote) && hasDismissal(clause));
}

function personDisposition(json: Record<string, unknown>, context?: LegalPersonContext): ReviewedDisposition | null {
  const raw = json.judgmentDisposition;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !context?.personId || !context.sourceUrl) return null;
  const value = raw as Record<string, unknown>;
  if (![1, 2].includes(value.version as number) || value.section !== '主文' || value.reviewStatus !== 'reviewed'
    || value.personId !== context.personId || !isHttpsSource(value.sourceUrl) || value.sourceUrl !== context.sourceUrl
    || typeof value.text !== 'string' || !value.text.trim() || value.text.length > 12_000
    || typeof value.result !== 'string' || !verdicts.has(value.result)) return null;
  if (value.version === 2 && (!record(value.upheldJudgment) || !boundedText(value.caseNumber)
    || !validDate(value.judgmentDate) || !boundedText(value.personScopeQuote))) return null;
  const text = value.text.trim();
  // This field contains ONLY the already selected person's verbatim main text.
  // A full document or reasons accidentally placed here is invalid, not a cue
  // to automatically assign all defendants' orders to the current person.
  if (text.split(/\r?\n/u).some(line => /^(?:(?:本院)?判決)?主文(?:[:：]|$)/u.test(compactHeading(line.trim()))
    || isReasonHeading(line) || isDocumentFooter(line))
    || /事\s*實\s*[及與]\s*理\s*由|犯\s*罪\s*事\s*實/u.test(text)) return null;
  const unsafe = /附表|附件|發回|先前|曾被|主張|辯稱|抗辯|求刑|求處|起訴意旨|公訴意旨/u.test(text)
    || /(?:一審|二審|原審|前審|原判決)[^。；\n]*(?:判處|判刑|有期徒刑|無期徒刑|死刑|拘役)/u.test(text)
    || /免訴|不受理/u.test(text);
  // Court layouts can split the action itself across lines. Normalize only
  // whitespace inside these exact phrases for comparison; keep sentence and
  // person boundaries, and preserve the verbatim text used for display/audit.
  const actionText = actionComparisonText(text);
  const detectedAction: DispositionAction = unsafe ? null
    : /(?:撤銷(?:其一審判決|原判)|原判決[^。\n]*撤銷)/u.test(actionText) ? 'revised'
      : hasDismissal(actionText) ? 'dismissed' : null;
  const action = value.version === 2 && detectedAction === 'dismissed'
    ? hasScopedDismissal(text, value.personScopeQuote as string) ? detectedAction : null
    : detectedAction;
  const appealOnly = action === 'dismissed' && !/無罪|有罪|犯[^。；\n]+罪/u.test(actionText);
  // Version 2 is ONLY the explicitly reviewed, entire-person appeal relationship.
  // Never accept a version-2 root result in place of its independently cited basis.
  if (value.version === 2) {
    const basis = !unsafe && appealOnly ? reviewedUpheldJudgment(value, context, json) : null;
    return { text, action, basis: basis?.basis ?? null,
      result: basis?.result ?? 'unknown', requiresReview: !basis };
  }
  const requiresReview = unsafe || appealOnly;
  return { text, action, basis: null,
    result: requiresReview ? 'unknown' : value.result as DispositionResult, requiresReview };
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
function boundedText(value: unknown, max = 200): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= max;
}
const compactReference = (value: string) => value.replace(/[\s\u3000]/gu, '');

/** Review data must bind BOTH court records, dates, person and exact current quote.
 * This is a consistency check, not an automated legal finding. Partial appeals,
 * resentencing, remands, unknown scope and chained references remain unsupported.
 */
function reviewedUpheldJudgment(value: Record<string, unknown>, context: LegalPersonContext,
  json: Record<string, unknown>): { basis: LegalJudgmentBasis; result: DispositionResult } | null {
  const link = record(value.upheldJudgment);
  const prior = record(link?.prior);
  if (!link || !prior || value.result !== 'unknown'
    || !boundedText(value.caseNumber) || !validDate(value.judgmentDate)
    || value.judgmentDate !== json.judgmentDate
    || !boundedText(value.personScopeQuote) || typeof value.text !== 'string'
    || !value.text.includes(value.personScopeQuote)
    || /之刑|刑部分|量刑|沒收|撤銷/u.test(value.personScopeQuote)
    || /撤銷|發回|改判|改處|有期徒刑|無期徒刑|死刑|拘役|罰金|褫奪公權/u.test(value.text)
    || link.reviewStatus !== 'reviewed' || link.relation !== 'appeal_dismissed'
    || link.scope !== 'entire_person_disposition' || link.personId !== context.personId
    || link.currentCaseNumber !== value.caseNumber || link.currentSourceUrl !== context.sourceUrl
    || link.currentDispositionText !== value.text || link.personScopeQuote !== value.personScopeQuote
    || link.evidenceSourceUrl !== context.sourceUrl || !boundedText(link.evidenceText, 4000)
    || !boundedText(prior.caseNumber) || link.priorCaseNumber !== prior.caseNumber
    || !compactReference(link.evidenceText).includes(compactReference(prior.caseNumber))
    || !validDate(prior.judgmentDate) || prior.judgmentDate >= value.judgmentDate
    || prior.personId !== context.personId || prior.version !== 1 || prior.upheldJudgment !== undefined
    || !isHttpsSource(prior.sourceUrl) || prior.sourceUrl === context.sourceUrl
    || !['court_judgment', 'court_published_main_text'].includes(prior.sourceKind as string)) return null;
  // Calling version 1 only prevents recursive / circular provenance chains.
  const selected = personDisposition({ judgmentDisposition: prior }, {
    personId: context.personId, sourceUrl: prior.sourceUrl,
  });
  if (!selected || selected.requiresReview || selected.action || selected.result === 'unknown') return null;
  return { basis: { sourceUrl: prior.sourceUrl, caseNumber: prior.caseNumber,
    judgmentDate: prior.judgmentDate, text: selected.text }, result: selected.result };

}

/** Explicit scoped outcome produced by reviewed public projection only.
 * A generic historical stage deliberately does not encode a current verdict.
 * Recheck every binding, exact court evidence and independently reviewed structured outcome.
 */
function officialSource(value: unknown, host: string): value is string {
  if(typeof value!=='string')return false;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash
    &&(u.hostname===host||u.hostname.endsWith('.'+host));}catch{return false;}
}
function verifiedPrimaryCourt(json: Record<string, unknown>, sourceUrl: unknown): sourceUrl is string {
  return officialSource(sourceUrl,'judicial.gov.tw') && Array.isArray(json.evidenceSources)
    && json.evidenceSources.some(item=>{const e=record(item);return e?.url===sourceUrl&&e.tier==='official'&&e.verificationStatus==='verified_case_source';});
}
function isExactHistoricalAcquittalSummary(value:string,allowNumber:boolean){
  const text=value.trim();
  const name=allowNumber?text.replace(/^[一二三四五六七八九十壹貳參肆伍陸柒捌玖拾\d]+[、.．]/u,''):text;
  // Accepted forms are reviewed direct person-name + disposition only, not arguments.
  return /^[\p{Script=Han}]{1,12}無罪。?$/u.test(name)
    && !/被告|原告|上訴|撤銷|發回|不受理|免訴|辯稱|抗辯|主張|求刑|請求|聲請|認為|表示|自稱|理由|前審|原審|判決|推定|應判|證明/u.test(name);
}
export function reviewedHistoricalOutcome(json: Record<string, unknown>, context?: LegalPersonContext): 'guilty'|'acquitted'|null {
  const v=record(json.historicalDisposition), f=record(json.finality);
  if(!v||!f||json.recordType!=='criminal'||f.status!=='historical_judgment_verified'
    ||!(f.isFinal===true||f.isFinal===null)||!boundedText(f.scope,1000)||v.scope!==f.scope
    ||v.version!=='scoped-court-outcome-v1'||v.verificationStatus!=='reviewed_exact_scope'
    ||!(v.result==='guilty'||v.result==='acquitted')||!context?.personId||v.personId!==context.personId
    ||v.sourceUrl!==context.sourceUrl||!verifiedPrimaryCourt(json,context.sourceUrl)
    ||!validDate(v.judgmentDate)||v.judgmentDate!==json.judgmentDate
    ||(f.isFinal===null && json.caseStage!=='criminal_judgment')
    ||(f.isFinal===true && (v.result==='guilty'?json.caseStage!=='criminal_judgment_final':!['acquitted_final','criminal_acquittal_final'].includes(String(json.caseStage)))))return null;
  if(json.judgmentDisposition!==undefined)return null;
  const j=record(json.historicalJudgmentDisposition);
  if(json.historicalJudgmentDisposition!==undefined && (!j||j.version!==1||j.reviewStatus!=='reviewed'
    ||!['主文','主文（本人結果摘要）'].includes(String(j.section))||j.personId!==context.personId||j.sourceUrl!==context.sourceUrl
    ||j.judgmentDate!==v.judgmentDate||j.caseNumber!==json.caseNumber||!boundedText(j.caseNumber)
    ||!boundedText(j.text,12000)||j.result!==v.result||json.judgmentInstance!==1||f.isFinal!==null))return null;
  if(j){
    if(j.section==='主文'){
      // Reuse the established main-text safety checks; no marker bypass.
      const selected=personDisposition({judgmentDisposition:j},context);
      if(!selected||selected.requiresReview||selected.action||selected.result!==v.result)return null;
      // Rejection-only guard: explicit reviewed marker is required; text cannot create a result.
      const mainCompact=String(j.text).replace(/[\s\u3000]+/gu,'');
      if(v.result==='guilty'&&(!/^[^。；，]{1,80}犯[^。；，]{1,120}罪[，,]*(?:(?:共(?:[貳參肆伍陸柒捌玖拾二三四五六七八九十]|[2-9]|[1-9][0-9])罪[，,]*各處)|(?:處|判處))(?:有期徒刑|無期徒刑|死刑|拘役|罰金)/u.test(mainCompact)
        ||/無罪|免訴|不受理|不成立|不構成|不另為|檢察官|請求|辯稱|抗辯|主張|聲請|求刑|起訴|應判/u.test(mainCompact)))return null;
      if(v.result==='acquitted'&&!isExactHistoricalAcquittalSummary(String(j.text),true))return null;
    }else{
      // Explicit non-verbatim person-scoped acquittal summary is not a quoted main text.
      if(j.textMode!=='person_scoped_summary_not_verbatim'||v.result!=='acquitted'
        ||!isExactHistoricalAcquittalSummary(String(j.text),false)
         )return null;
    }
  }
  let scoped=false;
  if(json.scopedOutcomes!==undefined){if(!Array.isArray(json.scopedOutcomes)||json.scopedOutcomes.length!==1)return null;
    const s=record(json.scopedOutcomes[0]);if(!s||s.scope!==f.scope)return null;
    const exact=f.isFinal===true?(v.result==='guilty'?s.result==='guilty_final':s.result==='acquitted_final'):
      v.result==='acquitted'&&((s.result==='acquitted_appellate'&&json.judgmentInstance===2)||(s.result==='acquitted_first_instance'&&json.judgmentInstance===1));
    if(!exact)return null;scoped=true;}
  return j||scoped?v.result:null;
}

export type JudicialPublicEvidenceLink={url:string;name:string;role:'court'|'appeal_notice'|'finality_notice'};
/** Prosecutorial official material supports only the reviewed procedural fact, never adjudication. */
export function judicialPublicEvidenceLinks(claimJson:unknown,primary?:string|null):JudicialPublicEvidenceLink[]{
  const json=record(claimJson);if(!json)return [];
  const links:JudicialPublicEvidenceLink[]=[],seen=new Set<string>(primary?[primary]:[]);
  if(Array.isArray(json.evidenceSources))for(const item of json.evidenceSources){const e=record(item);if(e?.tier==='official'&&e.verificationStatus==='verified_case_source'&&officialSource(e.url,'judicial.gov.tw')&&!seen.has(e.url)){seen.add(e.url);links.push({url:e.url,name:boundedText(e.name)?e.name:'司法機關',role:'court'});}}
  if(verifiedPrimaryCourt(json,primary)&&json.recordType==='criminal'&&record(json.finality)?.status==='historical_judgment_verified'&&Array.isArray(json.proceduralEvidenceSources)){
    for(const item of json.proceduralEvidenceSources){const e=record(item);if(e?.tier==='official'&&e.verificationStatus==='verified_procedure_source'
      &&(e.sourceRole==='appeal_notice'||e.sourceRole==='finality_notice')&&officialSource(e.url,'moj.gov.tw')&&!seen.has(e.url)){
      seen.add(e.url);links.push({url:e.url,name:boundedText(e.name)?e.name:'檢察機關',role:e.sourceRole});}}
  }
  return links;
}

/** Independently approved exact public case payload, not paired-input inference. Every field, type and outcome must match. */
const approvedFinalProtected = [
  {
    "claimId": "8e165e14-68e5-5ced-af11-9d62ac2fbc65",
    "personId": "80a2613b-cc0c-46d1-93ff-f3995d304848",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
    "claimValue": "馬英九於三中案及出售國民黨舊中央黨部大樓相關案件，2021年10月27日一審均獲判無罪，2025年12月31日二審維持無罪。其中舊中央黨部大樓背信部分於二審確定，其餘非常規交易、特別背信等部分經最高法院於2026年7月8日駁回檢察官上訴，全部無罪確定。",
    "json": {
      "caseKind": "other",
      "caseStage": "acquitted_final",
      "caseNumber": "最高法院115年度台上字第1904號",
      "recordType": "criminal",
      "judgmentDate": "2026-07-08",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "馬英九本人三中案及國民黨舊中央黨部大樓相關被訴部分均無罪確定",
        "basis": "一審全部無罪，二審維持，舊黨部背信部分二審先確定，其餘第三審檢察官上訴駁回。"
      },
      "scopedOutcomes": [
        {
          "scope": "馬英九本人三中案及國民黨舊中央黨部大樓相關被訴部分均無罪確定",
          "result": "acquitted_final",
          "judgmentDate": "2026-07-08",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人指定裁判範圍"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C6",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "直接前審裁判鏈及本人歷史結果"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C7",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "直接前審裁判鏈及本人歷史結果"
        }
      ],
      "historicalDisposition": {
        "version": "scoped-court-outcome-v1",
        "result": "acquitted",
        "personId": "80a2613b-cc0c-46d1-93ff-f3995d304848",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
        "judgmentDate": "2026-07-08",
        "scope": "馬英九本人三中案及國民黨舊中央黨部大樓相關被訴部分均無罪確定",
        "verificationStatus": "reviewed_exact_scope"
      }
    },
    "result": "acquitted"
  },
  {
    "claimId": "3c3ba0d1-cc2c-5660-b98a-a449ead85ba8",
    "personId": "af17c5df-152f-4b98-b94b-a06538a42eb3",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
    "claimValue": "蔡正元於三中案中，業務侵占及背信部分為想像競合，從重依業務侵占罪處有期徒刑3年6月，二審確定，並宣告沒收本人犯罪所得新臺幣239,197,983元，全部或一部不能沒收或不宜執行沒收時追徵其價額。另犯商業會計法不為記錄致生不實罪，處有期徒刑6月，如易科罰金，以新臺幣1,000元折算1日；公益侵占部分無罪。最高法院於2026年7月8日駁回被告及檢察官上訴。起訴書附表十二編號2至9之未登載事項因不能證明犯罪，不另為無罪諭知，亦已確定。各部分均已確定，刑期分列，不推定實際執行。",
    "json": {
      "caseKind": "other",
      "caseStage": "criminal_judgment_final",
      "caseNumber": "最高法院115年度台上字第1904號",
      "recordType": "criminal",
      "judgmentDate": "2026-07-08",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "蔡正元本人三中案業務侵占及背信、商業會計法部分有罪；公益侵占無罪；附表十二2至9不另為無罪諭知，各部分均已確定",
        "basis": "二審撤銷業務侵占及沒收部分後重新判決；第三審駁回被告及檢察官上訴，第三審明示其他部分已確定。"
      },
      "scopedOutcomes": [
        {
          "scope": "業務侵占與背信想像競合從重3年6月，本人沒收239,197,983元及條件追徵，二審確定",
          "result": "guilty_final",
          "judgmentDate": "2025-12-31",
          "judgmentInstance": 2,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5"
        },
        {
          "scope": "商業會計法不為記錄致生不實罪6月，易科每日1,000元，第三審確定",
          "result": "guilty_final",
          "judgmentDate": "2026-07-08",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
        },
        {
          "scope": "公益侵占無罪，第三審駁回檢察官上訴",
          "result": "acquitted_final",
          "judgmentDate": "2026-07-08",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
        },
        {
          "scope": "起訴書附表十二編號2至9未登載事項不另為無罪諭知，第三審確認已確定",
          "result": "non_separate_acquittal_final",
          "judgmentDate": "2026-07-08",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人指定裁判範圍"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "直接前審裁判鏈及本人歷史結果"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C8",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "直接前審裁判鏈及本人歷史結果"
        }
      ],
      "historicalMixedDisposition": {
        "version": "scoped-final-mixed-v1",
        "result": "mixed",
        "personId": "af17c5df-152f-4b98-b94b-a06538a42eb3",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
        "judgmentDate": "2026-07-08",
        "caseNumber": "最高法院115年度台上字第1904號",
        "scope": "蔡正元本人三中案業務侵占及背信、商業會計法部分有罪；公益侵占無罪；附表十二2至9不另為無罪諭知，各部分均已確定",
        "verificationStatus": "reviewed_exact_scope",
        "outcomes": [
          {
            "scope": "業務侵占與背信想像競合從重3年6月，本人沒收239,197,983元及條件追徵，二審確定",
            "result": "guilty_final",
            "judgmentDate": "2025-12-31",
            "judgmentInstance": 2,
            "isFinal": true,
            "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5"
          },
          {
            "scope": "商業會計法不為記錄致生不實罪6月，易科每日1,000元，第三審確定",
            "result": "guilty_final",
            "judgmentDate": "2026-07-08",
            "judgmentInstance": 3,
            "isFinal": true,
            "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
          },
          {
            "scope": "公益侵占無罪，第三審駁回檢察官上訴",
            "result": "acquitted_final",
            "judgmentDate": "2026-07-08",
            "judgmentInstance": 3,
            "isFinal": true,
            "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
          },
          {
            "scope": "起訴書附表十二編號2至9未登載事項不另為無罪諭知，第三審確認已確定",
            "result": "non_separate_acquittal_final",
            "judgmentDate": "2026-07-08",
            "judgmentInstance": 3,
            "isFinal": true,
            "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1"
          }
        ]
      }
    },
    "result": "mixed"
  }
,
  {
    "claimId": "28750fb9-8283-58e9-98a6-0125b942c11c",
    "personId": "4c9ec7d4-a77a-4db4-8df1-1d4db35143a1",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1",
    "claimValue": "黃聲全參選2022年苗栗縣第20屆第5選舉區縣議員，因對有投票權人交付不正利益，經苗栗地方法院依公職人員選舉罷免法第99條第1項判處有期徒刑3年10月、褫奪公權5年。臺灣高等法院臺中分院駁回其上訴，最高法院於2024年11月7日以上訴違背法律上程式駁回，原有罪判決確定。",
    "result": "guilty",
    "json": {
      "caseKind": "election_bribery",
      "caseStage": "criminal_judgment_final",
      "caseNumber": "最高法院113年度台上字第2190號",
      "recordType": "criminal",
      "judgmentDate": "2024-11-07",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "黃聲全本人交付不正利益罪有期徒刑3年10月、褫奪公權5年確定",
        "basis": "一審本人具名罪刑、二審維持；第三審依刑訴第395條前段程序駁回本人上訴，原有罪判決確定，非第三審另行實體判罪。"
      },
      "scopedOutcomes": [
        {
          "scope": "黃聲全本人交付不正利益罪有期徒刑3年10月、褫奪公權5年確定",
          "result": "guilty_final",
          "judgmentDate": "2024-11-07",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1",
          "courtAction": "defendant_appeal_dismissed_procedural",
          "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDM%2C111%2C%E9%81%B8%E8%A8%B4%2C6%2C20230906%2C2",
          "priorResultDate": "2023-09-06"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人第三審程序駁回、通常上訴救濟終結"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHM%2C112%2C%E9%81%B8%E4%B8%8A%E8%A8%B4%2C2884%2C20240222%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDM%2C111%2C%E9%81%B8%E8%A8%B4%2C6%2C20230906%2C2",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        }
      ],
      "historicalDisposition": {
        "version": "scoped-court-outcome-v1",
        "result": "guilty",
        "personId": "4c9ec7d4-a77a-4db4-8df1-1d4db35143a1",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1",
        "judgmentDate": "2024-11-07",
        "scope": "黃聲全本人交付不正利益罪有期徒刑3年10月、褫奪公權5年確定",
        "verificationStatus": "reviewed_exact_scope",
        "courtAction": "defendant_appeal_dismissed_procedural",
        "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDM%2C111%2C%E9%81%B8%E8%A8%B4%2C6%2C20230906%2C2",
        "priorResultDate": "2023-09-06"
      }
    }
  },
  {
    "claimId": "8e3de266-2bcf-5f12-9173-3ead1c78583e",
    "personId": "b2ddaabe-5904-455a-9c9d-d1a43d4443a8",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
    "claimValue": "莊豐安因三人以上共同詐欺取財，經第一審依想像競合規定從一重處有期徒刑1年5月。臺灣高等法院臺南分院維持其罪刑，最高法院於2026年9月16日從程序上駁回上訴，原有罪判決確定。",
    "result": "guilty",
    "json": {
      "caseKind": "fraud",
      "caseStage": "criminal_judgment_final",
      "caseNumber": "最高法院114年度台上字第1309號",
      "recordType": "criminal",
      "judgmentDate": "2026-09-16",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "莊豐安本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
        "basis": "一審罪刑由具名二、三審確認；二審維持本人罪刑，不予宣告沒收；第三審程序駁回本人上訴，想像競合文書部分亦從程序駁回，非新實體罪刑。"
      },
      "scopedOutcomes": [
        {
          "scope": "莊豐安本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
          "result": "guilty_final",
          "judgmentDate": "2026-09-16",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
          "courtAction": "defendant_appeal_dismissed_procedural",
          "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1",
          "priorResultDate": "2024-12-13"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人第三審程序駁回、通常上訴救濟終結"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        }
      ],
      "historicalDisposition": {
        "version": "scoped-court-outcome-v1",
        "result": "guilty",
        "personId": "b2ddaabe-5904-455a-9c9d-d1a43d4443a8",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
        "judgmentDate": "2026-09-16",
        "scope": "莊豐安本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
        "verificationStatus": "reviewed_exact_scope",
        "courtAction": "defendant_appeal_dismissed_procedural",
        "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1",
        "priorResultDate": "2024-12-13"
      }
    }
  },
  {
    "claimId": "4800b4d2-cf80-5d24-8603-5b692171b1a7",
    "personId": "e6b60835-41a6-4ee8-a405-4f26a0214224",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
    "claimValue": "蘇澤峰因三人以上共同詐欺取財，經第一審依想像競合規定從一重處有期徒刑1年5月。臺灣高等法院臺南分院維持其罪刑，最高法院於2026年9月16日從程序上駁回上訴，原有罪判決確定。",
    "result": "guilty",
    "json": {
      "caseKind": "fraud",
      "caseStage": "criminal_judgment_final",
      "caseNumber": "最高法院114年度台上字第1309號",
      "recordType": "criminal",
      "judgmentDate": "2026-09-16",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "蘇澤峰本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
        "basis": "一審具名罪刑，二審維持本人罪刑，不予宣告沒收；第三審程序駁回本人上訴，想像競合文書部分亦從程序駁回，非新實體罪刑。"
      },
      "scopedOutcomes": [
        {
          "scope": "蘇澤峰本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
          "result": "guilty_final",
          "judgmentDate": "2026-09-16",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
          "courtAction": "defendant_appeal_dismissed_procedural",
          "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=CYDM%2C109%2C%E8%A8%B4%2C247%2C20220613%2C1",
          "priorResultDate": "2022-06-13"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人第三審程序駁回、通常上訴救濟終結"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=CYDM%2C109%2C%E8%A8%B4%2C247%2C20220613%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        }
      ],
      "historicalDisposition": {
        "version": "scoped-court-outcome-v1",
        "result": "guilty",
        "personId": "e6b60835-41a6-4ee8-a405-4f26a0214224",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
        "judgmentDate": "2026-09-16",
        "scope": "蘇澤峰本人三人以上共同詐欺取財一罪有期徒刑1年5月確定",
        "verificationStatus": "reviewed_exact_scope",
        "courtAction": "defendant_appeal_dismissed_procedural",
        "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=CYDM%2C109%2C%E8%A8%B4%2C247%2C20220613%2C1",
        "priorResultDate": "2022-06-13"
      }
    }
  },
  {
    "claimId": "b02ae8c8-70e0-5fde-8e99-eaa6650df479",
    "personId": "e32f3855-8ea0-4eb1-b0a5-145f71cb71d3",
    "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1",
    "claimValue": "臺灣高等法院高雄分院於2023年10月12日撤銷第一審關於顏旭懋部分的判決，依想像競合規定從重論處共同運輸第二級毒品罪，判處無期徒刑、褫奪公權終身，另諭知相關物品沒收銷燬及沒收。最高法院於2024年1月10日以上訴不合法律上程式駁回，二審改判結果確定。",
    "result": "guilty",
    "json": {
      "caseKind": "drug_offense",
      "caseStage": "criminal_judgment_final",
      "caseNumber": "最高法院112年度台上字第5328號",
      "recordType": "criminal",
      "judgmentDate": "2024-01-10",
      "judgmentInstance": 3,
      "legalCasePublicEligible": true,
      "finality": {
        "status": "historical_judgment_verified",
        "isFinal": true,
        "scope": "顏旭懋本人共同運輸第二級毒品罪無期徒刑、褫奪公權終身確定",
        "basis": "二審具名撤銷改判，第三審依刑訴第395條前段程序駁回本人上訴，二審改判確定，非新實體罪刑；犯罪所得沒收聲請未獲採納。"
      },
      "scopedOutcomes": [
        {
          "scope": "顏旭懋本人共同運輸第二級毒品罪無期徒刑、褫奪公權終身確定",
          "result": "guilty_final",
          "judgmentDate": "2024-01-10",
          "judgmentInstance": 3,
          "isFinal": true,
          "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1",
          "courtAction": "defendant_appeal_dismissed_procedural",
          "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=KSHM%2C112%2C%E4%B8%8A%E8%A8%B4%2C365%2C20231012%2C1",
          "priorResultDate": "2023-10-12"
        }
      ],
      "evidenceSources": [
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "本人第三審程序駁回、通常上訴救濟終結"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=KSHM%2C112%2C%E4%B8%8A%E8%A8%B4%2C365%2C20231012%2C1",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        },
        {
          "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=PTDM%2C111%2C%E9%87%8D%E8%A8%B4%2C7%2C20230407%2C6",
          "name": "司法院裁判書原文",
          "tier": "official",
          "verificationStatus": "verified_case_source",
          "supports": "前審裁判鏈及本人實體歷史結果"
        }
      ],
      "historicalDisposition": {
        "version": "scoped-court-outcome-v1",
        "result": "guilty",
        "personId": "e32f3855-8ea0-4eb1-b0a5-145f71cb71d3",
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1",
        "judgmentDate": "2024-01-10",
        "scope": "顏旭懋本人共同運輸第二級毒品罪無期徒刑、褫奪公權終身確定",
        "verificationStatus": "reviewed_exact_scope",
        "courtAction": "defendant_appeal_dismissed_procedural",
        "priorResultSourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=KSHM%2C112%2C%E4%B8%8A%E8%A8%B4%2C365%2C20231012%2C1",
        "priorResultDate": "2023-10-12"
      }
    }
  }

] as const;
function exactJson(a:unknown,b:unknown):boolean {
  if(a===b)return true;
  if(typeof a!==typeof b||a===null||b===null||typeof a!=='object')return false;
  if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>exactJson(x,b[i]));
  const left=record(a),right=record(b);
  if(!left||!right)return false;
  const keys=Object.keys(left);
  return keys.length===Object.keys(right).length&&keys.every(k=>Object.prototype.hasOwnProperty.call(right,k)&&exactJson(left[k],right[k]));
}
// Separately protect reviewed civil invalidation; never infer criminal liability.
const approvedCivilInvalidation = {
  "claimId": "7565c959-a260-5481-9f3f-d8e855c56f94",
  "personId": "4c9ec7d4-a77a-4db4-8df1-1d4db35143a1",
  "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1",
  "claimValue": "苗栗地方法院於2023年5月31日合併判決黃聲全於2022年11月26日苗栗縣第20屆第5選舉區縣議員選舉之公告當選無效。臺灣高等法院臺中分院於2024年3月6日認其上訴無理由，駁回上訴，當選無效判決確定。 本筆為民事選舉裁判，非刑事罪責判決。",
  "json": {
    "caseKind": "election_validity",
    "caseStage": "election_winner_invalidated_reviewed_final",
    "caseNumber": "臺灣高等法院臺中分院112年度選上字第23號",
    "recordType": "election_civil",
    "judgmentDate": "2024-03-06",
    "judgmentInstance": 2,
    "legalCasePublicEligible": true,
    "finality": {
      "status": "historical_election_civil_verified",
      "isFinal": true,
      "scope": "黃聲全本人2022年苗栗縣第20屆第5選舉區縣議員當選無效確定",
      "basis": "一審合併判決本人公告當選無效；二審駁回本人上訴，明示兩造均不得上訴及再審。"
    },
    "scopedOutcomes": [
      {
        "scope": "黃聲全本人2022年苗栗縣第20屆第5選舉區縣議員當選無效確定",
        "result": "election_winner_invalidated",
        "judgmentDate": "2024-03-06",
        "judgmentInstance": 2,
        "isFinal": true,
        "sourceUrl": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1"
      }
    ],
    "evidenceSources": [
      {
        "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1",
        "name": "司法院裁判書原文",
        "tier": "official",
        "verificationStatus": "verified_case_source",
        "supports": "本人所涉民事選舉裁判及救濟教示"
      },
      {
        "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C5%2C20230531%2C1",
        "name": "司法院裁判書原文",
        "tier": "official",
        "verificationStatus": "verified_case_source",
        "supports": "直接前審民事選舉裁判（合併案號交叉佐證）"
      },
      {
        "url": "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C7%2C20230531%2C1",
        "name": "司法院裁判書原文",
        "tier": "official",
        "verificationStatus": "verified_case_source",
        "supports": "直接前審民事選舉裁判（合併案號交叉佐證）"
      }
    ]
  }
} as const;
const protectedCivilReferences = new Set<string>(["https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1","臺灣高等法院臺中分院112年度選上字第23號","https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C5%2C20230531%2C1","https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C7%2C20230531%2C1"]);
export function requiresReviewedCivilInvalidation(json:Record<string,unknown>,context?:LegalPersonContext):boolean {
 const queue:unknown[]=[json];const seen=new Set<object>();
 if(context?.claimId===approvedCivilInvalidation.claimId||(typeof context?.sourceUrl==='string'&&protectedCivilReferences.has(context.sourceUrl)))return true;
 while(queue.length){const v=queue.pop();if(typeof v==='string'){if(protectedCivilReferences.has(v))return true;}else if(v&&typeof v==='object'&&!seen.has(v)){seen.add(v);for(const x of Object.values(v))queue.push(x);}}
 return false;
}
export function validReviewedCivilInvalidation(json:Record<string,unknown>,context?:LegalPersonContext,text?:string|null):boolean {
 const a=approvedCivilInvalidation;
 return context?.claimId===a.claimId&&context.personId===a.personId&&context.sourceUrl===a.sourceUrl&&text===a.claimValue&&exactJson(json,a.json);
}

/** Exact protected judgment chain, even if the primary claim source is changed. No fuzzy matching. */
const protectedCourtReferences = new Set<string>([
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHM%2C112%2C%E9%81%B8%E4%B8%8A%E8%A8%B4%2C2884%2C20240222%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDM%2C111%2C%E9%81%B8%E8%A8%B4%2C6%2C20230906%2C2",
"最高法院113年度台上字第2190號",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1",
"最高法院114年度台上字第1309號",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=CYDM%2C109%2C%E8%A8%B4%2C247%2C20220613%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=KSHM%2C112%2C%E4%B8%8A%E8%A8%B4%2C365%2C20231012%2C1",
"https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=PTDM%2C111%2C%E9%87%8D%E8%A8%B4%2C7%2C20230407%2C6",
"最高法院112年度台上字第5328號",
  "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1",
  "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C6",
  "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C7",
  "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5",
  "https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C8",
  "最高法院115年度台上字第1904號",
  "臺灣高等法院110年度金上重訴字第61號",
  "臺灣臺北地方法院107年度金重訴字第12號"
]);
function containsProtectedCourtReference(json:Record<string,unknown>):boolean {
  const queue:unknown[]=[json];const seen=new Set<object>();
  while(queue.length){const value=queue.pop();if(typeof value==='string'){if(protectedCourtReferences.has(value))return true;}else if(value&&typeof value==='object'&&!seen.has(value)){seen.add(value);for(const x of Object.values(value))queue.push(x);}}
  return false;
}
export function requiresReviewedMixedOutcome(json:Record<string,unknown>,context?:LegalPersonContext):boolean{
  const outcomes=Array.isArray(json.scopedOutcomes)?json.scopedOutcomes.map(record):[];
  return approvedFinalProtected.some(a=>context?.claimId===a.claimId)
    ||(typeof context?.sourceUrl==='string'&&protectedCourtReferences.has(context.sourceUrl))
    ||containsProtectedCourtReference(json)
    ||Object.prototype.hasOwnProperty.call(json,'historicalMixedDisposition')
    ||record(json.historicalDisposition)?.courtAction==='defendant_appeal_dismissed_procedural'
    ||outcomes.some(x=>x?.courtAction==='defendant_appeal_dismissed_procedural')
    ||(json.caseStage==='criminal_judgment_final'&&outcomes.some(x=>x?.result==='guilty_final')&&outcomes.some(x=>x?.result==='acquitted_final'||x?.result==='non_separate_acquittal_final'));
}
export function reviewedHistoricalMixedOutcome(json:Record<string,unknown>, context?:LegalPersonContext,text?:string|null):'mixed'|'acquitted'|'guilty'|null{
  const approved=approvedFinalProtected.find(a=>context?.claimId===a.claimId&&context.personId===a.personId&&context.sourceUrl===a.sourceUrl);
  return approved&&text===approved.claimValue&&exactJson(json,approved.json)?approved.result:null;
}

/** A historical court decision has a known stage, not necessarily a known current finality. */
export function historicalJudgmentFinalityUnknown(json: Record<string, unknown>) {
  const finality = record(json.finality);
  return json.recordType === 'criminal' && finality?.status === 'historical_judgment_verified' && finality.isFinal === null;
}

/** A confirmed finality marker is limited to the reviewed charge scope, not the person or enforcement. */
function historicalJudgmentFinalityConfirmed(json: Record<string, unknown>) {
  const finality = record(json.finality);
  return json.recordType === 'criminal' && finality?.status === 'historical_judgment_verified'
    && finality.isFinal === true && typeof finality.scope === 'string' && Boolean(finality.scope.trim())
    && ['criminal_judgment_final', 'acquitted_final', 'criminal_acquittal_final'].includes(String(json.caseStage));
}

function isReviewedCivilStage(stage:unknown){
  return typeof stage==='string'&&['election_action_dismissed_finality_unknown','election_winner_action_dismissed_finality_unknown','election_winner_action_dismissed_final','election_winner_invalidated_reviewed_final'].includes(stage);
}
function reviewedCivilStatus(json:Record<string,unknown>):LegalCaseStatus|null{
  if(json.recordType!=='election_civil'||record(json.finality)?.status!=='historical_election_civil_verified')return null;
  const f=record(json.finality),stage=json.caseStage;
  if(stage==='election_action_dismissed_finality_unknown'&&f?.isFinal===null&&json.judgmentInstance===1)return 'electionActionDismissedUnknown';
  if(stage==='election_winner_action_dismissed_finality_unknown'){
    const values=json.scopedOutcomes;
    const s=Array.isArray(values)&&values.length===1?record(values[0]):null;
    if(f?.isFinal!==null||json.judgmentInstance!==1||!s||s.result!=='election_winner_action_dismissed'||s.isFinal!==null
      ||s.judgmentInstance!==1||!validDate(json.judgmentDate)||s.judgmentDate!==json.judgmentDate
      ||!boundedText(f.scope,1000)||s.scope!==f.scope||!verifiedPrimaryCourt(json,s.sourceUrl)
      ||['historicalDisposition','historicalMixedDisposition','scopedFinalityReview','judgmentDisposition'].some(k=>Object.prototype.hasOwnProperty.call(json,k)))return null;
    return 'electionWinnerActionDismissedUnknown';
  }
  if(stage==='election_winner_action_dismissed_final'&&f?.isFinal===true&&json.judgmentInstance===2)return 'electionWinnerActionDismissedFinal';
  if(stage==='election_winner_invalidated_reviewed_final'&&f?.isFinal===true&&json.judgmentInstance===2)return 'electionWinnerInvalidatedFinal';
  return null;
}
// A stage alone is not enough to assert the result. Malformed new civil records show no outcome narrative.
/** Extract display excerpts from reviewed person-scoped 主文 only.
 * Legacy narratives remain readable, but are never treated as a current verdict.
 * No review/publication flags or input records are changed here.
 */
export function legalRecordPresentation(text: string | null, json: Record<string, unknown>, context?: LegalPersonContext) {
  if(requiresReviewedCivilInvalidation(json,context)&&!validReviewedCivilInvalidation(json,context,text))return {offenses:[] as string[],notes:[] as string[],action:null,hasReviewedMain:false,basis:null,reviewedResult:'unknown' as DispositionResult,dispositionConflict:true,requiresMixed:true,scopedHistoricalResult:null,narrative:'',penalties:[] as string[],showNarrative:false,historical:false,historicalFinalityConfirmed:false,historicalFirstInstance:false,judgmentDate:null};
  if(isReviewedCivilStage(json.caseStage)&&!reviewedCivilStatus(json))return {offenses:[] as string[],notes:[] as string[],action:null,hasReviewedMain:false,basis:null,reviewedResult:'unknown' as DispositionResult,dispositionConflict:true,requiresMixed:false,scopedHistoricalResult:null,narrative:'',penalties:[] as string[],showNarrative:false,historical:false,historicalFinalityConfirmed:false,historicalFirstInstance:false,judgmentDate:null};
  const protectedRequired=requiresReviewedMixedOutcome(json,context);
  const protectedResult=protectedRequired?reviewedHistoricalMixedOutcome(json,context,text):null;
  if(protectedRequired&&!protectedResult)return {offenses:[] as string[],notes:[] as string[],action:null,hasReviewedMain:false,basis:null,reviewedResult:'unknown' as DispositionResult,dispositionConflict:true,requiresMixed:true,scopedHistoricalResult:null,narrative:'',penalties:[] as string[],showNarrative:false,historical:true,historicalFinalityConfirmed:false,historicalFirstInstance:false,judgmentDate:null};
  const original = text?.trim() ?? '';
  const stage = typeof json.caseStage === 'string' ? json.caseStage : '';
  const criminal = json.recordType === 'criminal'
    && (stage.startsWith('criminal_judgment') || stage === 'historical_criminal_judgment_final' || acquittalStages.includes(stage));
  const disposition = criminal ? personDisposition(json, context) : null;
  const dispositionConflict = Boolean(disposition && acquittalStages.includes(stage)
    && ['guilty', 'mixed'].includes(disposition.result));
  const mixedMarkerPresent = protectedRequired;
  const scopedMarkerPresent = Object.prototype.hasOwnProperty.call(json,'historicalDisposition') || mixedMarkerPresent;
  const scopedResult = mixedMarkerPresent ? protectedResult : reviewedHistoricalOutcome(json,context);
  const complex = !disposition || disposition.requiresReview || dispositionConflict;
  const reviewedResult: DispositionResult = scopedMarkerPresent ? scopedResult ?? 'unknown' : complex ? 'unknown' : disposition.result;
  const explicitHistoricalFinality = historicalJudgmentFinalityConfirmed(json);
  const historicalFinalityConfirmed = explicitHistoricalFinality && (!scopedMarkerPresent || scopedResult!==null);
  const historical = historicalJudgmentFinalityUnknown(json) || explicitHistoricalFinality;
  // For verified historical summaries, the full reviewed narrative retains all conditions.
  // Do not extract partial penalties from court-layout text or imply a current sentence.
  const canExtract = !historical && !complex && ['guilty', 'mixed'].includes(reviewedResult);
  const clauses = (disposition?.basis?.text ?? disposition?.text ?? '').split(/[，；;。\n]/u).map(s => s.trim()).filter(Boolean);
  const offenses = [
    '利用職務機會詐取財物及不違背職務收受賄賂等罪',
    '非公務機關未於蒐集特定目的必要範圍內利用個人資料罪',
    '對連署人交付賄賂使其為特定被連署人連署罪',
    '預備對於候選人交付賄賂而約其放棄競選罪',
    '對有投票權人預備交付賄賂罪', '公務員洩漏國防以外之秘密文書罪',
    '交付、收受供偽造有價證券之器械、原料罪', '填製不實會計憑證罪',
    '公務員抑留不發職務上應發款項案', '使公務員登載不實案',
    '虛偽遷徙戶籍取得投票權而投票', '圖利及公司法等案',
    '交付財物罪', '交付賄賂案', '預備賄選案', '農會賄選案', '議長賄選案',
    '違法收受政治獻金', '妨害公務等罪', '妨害投票案件', '助理費案',
    '利用職務上機會詐取財物罪', '利用職務機會詐取財物罪', '不違背職務收受賄賂罪',
    '水土保持法非法占用致水土流失未遂罪', '虛偽遷徙戶籍取得投票權而投票罪',
    '散布文字、圖畫誹謗罪', '散播謠言意圖使人不當選罪', '公務員抑留不發職務上應發款項罪',
    '公司法未繳納股款罪', '虛偽記載公開說明書罪', '使公務員登載不實罪',
    '藥事法販賣偽藥罪', '意圖營利聚眾賭博罪', '圖利聚眾賭博罪',
    '對主管事務圖利罪', '違反農會法交付財物罪', '公然侮辱罪', '侮辱公務員罪',
    '加重誹謗罪', '詐欺取財罪', '過失致人於死', '過失傷害罪', '投票受賄罪',
    '操縱股價罪', '偽造文書罪', '妨害公務罪', '妨害自由罪', '妨害名譽罪',
    '恐嚇取財罪', '誹謗罪', '傷害罪', '誣告罪', '偽證罪',
  ].sort((a, b) => b.length - a.length);
  const matched: string[] = [];
  if (canExtract) {
    for (const clause of clauses) {
      if (/無罪|不成立|不構成|被訴|涉嫌|不另為/.test(clause)) continue;
      let remaining = clause;
      for (const offense of offenses) {
        if (remaining.includes(offense)) {
          matched.push(offense);
          remaining = remaining.split(offense).join('');
        }
      }
    }
  }
  // Preserve complete penalty clauses: totals, individual counts, reductions,
  // probation and conversion conditions must not become an invented total.
  const penalties: string[] = [];
  if (canExtract) {
    for (const clause of clauses) {
      if (/本次|本筆|未確認|未核實|待補|最終|後續|不能標示|無罪|不成立|不構成|不另為/.test(clause)) continue;
      const index = clause.search(/(?:應執行|各判|各處|各有期|判處(?!理)|處有期|判刑|減為|有期徒刑|無期徒刑|死刑|拘役|罰金|緩刑|褫奪公權|得易科|得以每日|易科罰金|得易服|易服勞役|向公庫|並於確定後|於判決確定後|沒收)/);
      if (index < 0) {
        if (/折算|追徵|付保護管束/.test(clause)) penalties.push(clause);
        continue;
      }
      let excerpt = clause.slice(index);
      // Do not cut off a separate offense's name when several counts share a card.
      if (matched.filter(offense => clause.includes(offense)).length || /另涉|另犯|部分|各/.test(clause)) {
        const offenseIndex = Math.min(...matched.filter(offense => clause.includes(offense)).map(offense => clause.indexOf(offense)), index);
        excerpt = clause.slice(offenseIndex);
      }
      if (/部分|各|不得|如易|應於|不能沒收|未扣案|扣案物|並沒收|併科/.test(clause)) excerpt = clause;
      penalties.push(excerpt);
    }
  }
  return {
    offenses: [...new Set(matched)],
    // These are source excerpts only; classification never inspects this array.
    notes: historical || complex ? [] : clauses.filter(clause => /無罪|不成立|不構成|不另為/.test(clause)),
    // A verified appeal disposition is useful even without a known verdict.
    action: disposition?.action ?? null,
    hasReviewedMain: Boolean(disposition),
    basis: !complex ? disposition.basis : null,
    reviewedResult,
    dispositionConflict: dispositionConflict || (scopedMarkerPresent && !scopedResult),
    requiresMixed: mixedMarkerPresent,
    scopedHistoricalResult: scopedResult,
    // Keep the person's actual disposition visible, with the original source
    // narrative retained separately in the expandable full-record view.
    narrative: mixedMarkerPresent && !scopedResult ? '' : historical ? original : disposition?.text ?? original,
    penalties: [...new Set(penalties)],
    // Keep context visible whenever reliable compact excerpts cannot be produced.
    showNarrative: (mixedMarkerPresent && !scopedResult) ? false : historical || Boolean(disposition?.basis) || complex || !matched.length || !penalties.length,
    historical,
    historicalFinalityConfirmed,
    historicalFirstInstance: historical && (stage === 'criminal_judgment_first_instance' || (scopedResult!==null && json.judgmentInstance===1)),
    judgmentDate: typeof json.judgmentDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(json.judgmentDate) ? json.judgmentDate : null,
  };
}

export type LegalCaseStatus = 'indicted' | 'deferred' | 'nonFinal' | 'final' | 'finalityUnknown' | 'proceduralOrder' | 'prosecutionNotAccepted' | 'prosecutionNotAcceptedWithdrawal' | 'electionActionDismissedUnknown' | 'electionWinnerActionDismissedUnknown' | 'electionWinnerActionDismissedFinal' | 'electionWinnerInvalidatedFinal' | 'other';
export type LegalJudgmentResult = 'guilty' | 'acquitted' | 'mixed' | 'notJudged' | 'unknown' | 'notApplicable';

/** Procedural status and verdict are independent; unknown is not non-final. */
export function legalCaseClassification(json: Record<string, unknown>, presentation: ReturnType<typeof legalRecordPresentation>) {
  if(presentation.requiresMixed&&!presentation.scopedHistoricalResult)return {status:'finalityUnknown' as LegalCaseStatus,result:'unknown' as LegalJudgmentResult};
  const stage = typeof json.caseStage === 'string' ? json.caseStage : '';
  let status: LegalCaseStatus = 'other';
  let result: LegalJudgmentResult = 'unknown';
  const final = ['criminal_judgment_final', 'historical_criminal_judgment_final', 'acquitted_final', 'criminal_acquittal_final'];
  const nonFinal = ['criminal_judgment_non_final', 'criminal_judgment_first_instance', 'criminal_judgment_appellate_non_final', 'acquitted_non_final', 'criminal_acquittal_non_final'];
  if(isReviewedCivilStage(stage)) return {status:reviewedCivilStatus(json)??'other' as LegalCaseStatus,result:'notApplicable' as LegalJudgmentResult};
  if (json.recordType && json.recordType !== 'criminal') return { status, result: 'notApplicable' as LegalJudgmentResult };
  if (stage === 'criminal_procedural_order' && json.recordType==='criminal' && record(json.finality)?.status==='historical_procedural_disposition_verified' && record(json.finality)?.isFinal===null)
    return { status: 'proceduralOrder' as LegalCaseStatus, result: 'notApplicable' as LegalJudgmentResult };
  if (stage === 'criminal_prosecution_not_accepted_withdrawal' && json.recordType==='criminal' && record(json.finality)?.status==='historical_procedural_disposition_verified' && record(json.finality)?.isFinal===null)
    return { status: 'prosecutionNotAcceptedWithdrawal' as LegalCaseStatus, result: 'notApplicable' as LegalJudgmentResult };
  if (stage === 'prosecution_terminated_due_death' && json.recordType==='criminal')
    return { status: 'prosecutionNotAccepted' as LegalCaseStatus, result: 'notApplicable' as LegalJudgmentResult };
  if (stage === 'indicted' || stage === 'criminal_indicted') return { status: 'indicted' as LegalCaseStatus, result: 'notJudged' as LegalJudgmentResult };
  if (stage === 'deferred_prosecution' || stage === 'criminal_deferred_prosecution') return { status: 'deferred' as LegalCaseStatus, result: 'notJudged' as LegalJudgmentResult };
  if (final.includes(stage)) status = 'final';
  else if (nonFinal.includes(stage)) status = 'nonFinal';
  else if (stage === 'criminal_judgment') status = 'finalityUnknown';
  if (status !== 'other' && historicalJudgmentFinalityUnknown(json)) status = 'finalityUnknown';
  // The ultimate case outcome and the latest court's action are distinct. A reviewed
  // procedural dismissal of the prosecutor's appeal can leave an acquittal final,
  // but is not itself a substantive acquittal judgment.
  const historicalMarker=record(json.historicalDisposition);
  const outcomes=Array.isArray(json.scopedOutcomes)?json.scopedOutcomes:[];
  const actionOutcome=outcomes.map(record).find(x=>x&&Object.prototype.hasOwnProperty.call(x,'courtAction'));
  if((historicalMarker&&Object.prototype.hasOwnProperty.call(historicalMarker,'courtAction'))||actionOutcome){
    const valid=historicalMarker?.courtAction==='prosecutor_appeal_dismissed_procedural'
      && actionOutcome?.courtAction===historicalMarker.courtAction
      && outcomes.length===1&&actionOutcome.result==='acquitted_final'&&actionOutcome.isFinal===true
      && actionOutcome.judgmentInstance===3&&json.judgmentInstance===3&&stage==='acquitted_final'
      && status==='final'&&presentation.scopedHistoricalResult==='acquitted'
      && actionOutcome.sourceUrl===historicalMarker.sourceUrl&&actionOutcome.judgmentDate===json.judgmentDate
      && actionOutcome.scope===record(json.finality)?.scope&&verifiedPrimaryCourt(json,actionOutcome.sourceUrl);
    const validDefendant=historicalMarker?.courtAction==='defendant_appeal_dismissed_procedural'
      && actionOutcome?.courtAction===historicalMarker.courtAction
      && outcomes.length===1&&actionOutcome.result==='guilty_final'&&actionOutcome.isFinal===true
      && actionOutcome.judgmentInstance===3&&json.judgmentInstance===3&&stage==='criminal_judgment_final'
      && status==='final'&&presentation.requiresMixed&&presentation.scopedHistoricalResult==='guilty'
      && actionOutcome.sourceUrl===historicalMarker.sourceUrl&&actionOutcome.judgmentDate===json.judgmentDate
      && actionOutcome.scope===record(json.finality)?.scope&&verifiedPrimaryCourt(json,actionOutcome.sourceUrl)
      && actionOutcome.priorResultSourceUrl===historicalMarker.priorResultSourceUrl
      && actionOutcome.priorResultDate===historicalMarker.priorResultDate
      && actionOutcome.priorResultSourceUrl!==actionOutcome.sourceUrl&&verifiedPrimaryCourt(json,actionOutcome.priorResultSourceUrl)
      && validDate(actionOutcome.priorResultDate)&&validDate(json.judgmentDate)&&actionOutcome.priorResultDate<json.judgmentDate;
    return {status:(valid||validDefendant?'final':'finalityUnknown') as LegalCaseStatus,result:'notApplicable' as LegalJudgmentResult};
  }
  if (presentation.dispositionConflict) {
    if ((Object.prototype.hasOwnProperty.call(json,'historicalDisposition') || presentation.requiresMixed) && status!=='other') status='finalityUnknown';
    return { status, result };
  }
  // Specific reviewed legacy acquittal metadata is preserved. Generic case stage,
  // penalty keywords, and a defendant's assertions do not establish a verdict.
  if (presentation.scopedHistoricalResult) result = presentation.scopedHistoricalResult;
  else if (acquittalStages.includes(stage)) result = 'acquitted';
  else if (status !== 'other') result = presentation.reviewedResult;

  return { status, result };
}

/** Rendering decisions only; never interpret the source narrative as evidence. */
export function legalRecordDisplay(presentation: ReturnType<typeof legalRecordPresentation>,
  classification: ReturnType<typeof legalCaseClassification>) {
  const datePrefix = /^裁判日期[：:]\s*(\d{4}-\d{2}-\d{2})(?:[。\s]|$)/u.exec(presentation.narrative);
  const isCriminalJudgment = ['nonFinal', 'final', 'finalityUnknown'].includes(classification.status);
  return {
    showOffense: presentation.offenses.length > 0,
    showSentence: presentation.penalties.length > 0,
    showResult: classification.result !== 'unknown' && classification.result !== 'notApplicable',
    showDate: Boolean(presentation.judgmentDate)
      && !(presentation.showNarrative && datePrefix?.[1] === presentation.judgmentDate),
    notice: !isCriminalJudgment ? null
      : presentation.historicalFinalityConfirmed ? 'historicalFinal' as const
        : presentation.historical ? 'historical' as const
        : !presentation.hasReviewedMain ? 'legacy' as const
        : presentation.reviewedResult === 'unknown' ? 'incomplete' as const : null,
  };
}