export const archiveThemes = [
{id:'elections',path:'/elections',zh:'選舉與選區',en:'Elections & districts',x:18,y:44.6,w:18,h:31,lx:'47%',ly:'100%',px:'10%',py:'37%',description:'查選區、歷屆票數與下一場選舉。',descriptionEn:'Explore districts, results and upcoming elections.'},
{id:'pledges',path:'/pledges',zh:'政見追蹤',en:'Campaign pledges',x:37.6,y:42.6,w:10,h:22,lx:'54%',ly:'100%',px:'34%',py:'42%',description:'查公報政見，比較候選人的承諾。',descriptionEn:'Read and compare official campaign pledges.'},
{id:'work',path:'/legislative-work',zh:'公職工作紀錄',en:'Public office records',x:84,y:25,w:11,h:25,lx:'42%',ly:'103%',px:'94%',py:'15%',description:'查出席、表決及質詢，追蹤任內行動。',descriptionEn:'Review attendance, voting and questioning.'},
{id:'assets',path:'/asset-disclosures',zh:'財產申報',en:'Asset disclosures',x:23.1,y:79,w:30,h:25,lx:'57%',ly:'88%',px:'17%',py:'94%',description:'依年份、職位與選區比較申報。',descriptionEn:'Compare disclosures by year, office and district.'},
{id:'justice',path:'/justice',zh:'司法紀錄',en:'Judicial records',x:86,y:70.2,w:23,h:25,lx:'44%',ly:'99%',px:'95%',py:'93%',description:'查法院來源、程序與已收錄結果。',descriptionEn:'Review court sources, proceedings and recorded outcomes.'}
] as const;
export const archiveOutlinePaths = ["M9 28L27 30L26.5 60L9 60Z","M34.1 32.6L40.7 32.2L41.1 32.8L40.8 52.7L34.1 52.5Z","M80.7 28L81.6 26.7C80.6 24 80.7 19 82 16C83.4 12.2 85.2 13.4 85.5 18.3Q85.8 20.3 85.3 22.1L86.5 23L86.6 24.8L87.4 25.3L87.4 35L81 37.1L81.2 31L80.6 30Z","M8.9 76.8L18.5 75.2L19.5 71L26.8 69.4L27.3 67L34.5 66.4L35.4 77L37.5 80L37.6 84.4L33 86.8L11.9 91Z","M75.6 73.5L79.4 63.2L81 63L82.4 60L84 59.8L84.7 58.2L96.6 60.7L97.3 62.3L93.2 82.3L90.8 82.5L76 76.2Z"] as const;
export const isArchiveThemeAvailable = (id:string) => id!=='assets'||import.meta.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES==='true';
