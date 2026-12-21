export const pilotPersonId = '9a63a142-bc4b-4140-9ac7-a60c6b31075f';
const gazettePath = '/113/02第11屆區域立法委員選舉/02臺北市/第5選舉區/臺北市立委第5選舉區.pdf';
export const pilotPledge = {
  id: '2024-ly11-taipei-5-07-social-assistance',
  label: '政見 #03',
  title: '修正《社會救助法》，降低弱勢補助門檻',
  source: 'https://eebulletin.cec.gov.tw' + encodeURI(gazettePath) + '#page=2',
  statusLabel: '推進中',
  conclusion: '已查到共同提案、連署和質詢；未查到這項修法三讀或公布，不等於補助門檻已降低。',
  verifiedOn: '2026-12-21',
  law: 'https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=D0050078',
} as const;

export type PilotEvidence = {
  id: string;
  date: string;
  session: string;
  kind: 'proposal' | 'oral' | 'context';
  title: string;
  role: string;
  relevance: '直接對應' | '部分對應';
  rationale: string;
  facts: string;
  outcome: string;
  analysis: string;
  source: string;
  material?: string;
  video?: string;
};

export const pilotEvidence: readonly PilotEvidence[] = [
  {
    id: 'bill-202110113910000', date: '2025-04-30', session: '3', kind: 'proposal', title: '《社會救助法》部分條文修正草案：無家者專章', role: '共同提案',
    relevance: '部分對應', rationale: '第 17 條之七涉及無家者工作收入認定和申請協助，未全面放寬低收或中低收入戶資格。',
    facts: '與郭昱晴共同提案，擬增訂無家者居住、就業、醫療與福利服務。',
    outcome: '第 3 會期第 10 次院會交付審查；這一天是議案文書印發日，不是表決日。',
    analysis: '這是針對特定族群的實質改善；不能用案名把它算成整條政見已完成。',
    source: 'https://ppg.ly.gov.tw/ppg/bills/202110113910000/details', material: 'https://ppg.ly.gov.tw/ppg/download/agenda1/02/pdf/11/03/10/LCEWA01_110310_00036.pdf',
  },
  {
    id: 'committee-20250707', date: '2025-07-07', session: '3', kind: 'context', title: '衛環委員會詢答：社會救助法多個版本', role: '議案進度，非本人行動',
    relevance: '部分對應', rationale: '她共同提出的無家者專章是當天第 26 案；與其他草案併列，不等於每個版本都由她支持。',
    facts: '議程包括救助資格、脫貧與無家者服務等不同版本。',
    outcome: '公報標示僅詢答，未見這次會議表決通過或否決該草案。',
    analysis: '這是程序往前，不是條文結果；不能從排審推論政見已落實。',
    source: 'https://ppg.ly.gov.tw/ppg/publications/official-gazettes/114/66/04/details',
  },
  {
    id: 'ivod-164477', date: '2025-10-21', session: '4', kind: 'oral', title: '院會質詢：追問政院版社救法送案時間', role: '本人質詢',
    relevance: '部分對應', rationale: '有追問修法時程並要求推動無家者專法，但沒有就普遍補助門檻提出確定落地結果。',
    facts: '吳沛憶追問送案時程並請政院研擬無家者專法。衛福部長石崇良說各方意見仍在溝通，也有財源變數。',
    outcome: '這段答詢未給確切送案日期；已說明的理由不等於獨立證實的原因，不能寫成否決理由。',
    analysis: '追問交付時程和提出替代路徑，比表態更具體。下一個可驗證節點是可查的正式送案紀錄，而非答詢本身。',
    source: 'https://ivod.ly.gov.tw/Demand/Speech/164477', video: 'https://ivod.ly.gov.tw/Play/Clip/1M/164477',
  },
  {
    id: 'bill-202110180800000', date: '2025-12-24', session: '4', kind: 'proposal', title: '《社會救助法》整部修正草案：放寬部分資格', role: '連署，非提案人',
    relevance: '直接對應', rationale: '草案第 4 條擬將自住房屋排除於低收入戶家庭財產限額，直接調整救助資格，但沒有等於取消其他門檻。',
    facts: '她是范雲等人版本的連署人。這一天是議案文書印發日。',
    outcome: '議案頁列交付審查，未查到該草案三讀。',
    analysis: '這筆對門檻的關聯比無家者專章直接，貢獻角色則不同。受惠仍限於符合其他要件的人。',
    source: 'https://ppg.ly.gov.tw/ppg/bills/202110180800000/details', material: 'https://ppg.ly.gov.tw/ppg/download/agenda1/02/pdf/11/04/15/LCEWA01_110415_00035.pdf#page=4',
  },
  {
    id: 'hearing-20261214', date: '2026-12-14', session: '6', kind: 'context', title: '公聽會：社會救助法修法方向', role: '議題進度，非本人行動',
    relevance: '直接對應', rationale: '衛福部報告涉及居住、家庭應計人口、財產認定和脫貧緩衝，直接關係資格門檻。',
    facts: '衛環委員會舉行公聽會，衛福部書面說明擬調整的資格與脫貧措施。',
    outcome: '公聽會及機關報告不等於院版正式送案、表決或施行。',
    analysis: '可以繼續追新版條文是否保留這些措施；不能把部會規劃登記成個人政績。',
    source: 'https://ppg.ly.gov.tw/ppg/sittings/2026120922/details?meetingDate=115%2F12%2F14', material: 'https://ppg.ly.gov.tw/ppg/SittingAttachment/download/2026120922/26100052410611227003.pdf',
  },
];
