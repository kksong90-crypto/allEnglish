import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../student-shell.css',import.meta.url),'utf8');
function extract(name){const marker=html.includes('async function '+name+'(')?'async function '+name+'(':'function '+name+'(';const a=html.indexOf(marker),b=html.indexOf('\n}',a);assert.ok(a>=0&&b>a,name);return html.slice(a,b+2);}
async function settle(){for(let i=0;i<6;i++)await Promise.resolve();}
function harness(){
 const nodes=Object.fromEntries(['home-learning-content','exam-table','schedule-summary-view'].map(id=>[id,{innerHTML:'',dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v;}}]));
 const pending=[],forces=[];let clock=20000;
 const ctx={document:{getElementById:id=>nodes[id],visibilityState:'visible'},currentUser:{token:'synthetic',role:'student'},studentSessionEpoch:1,homeScheduleRequestSerial:0,myScheduleRequestSerial:0,myScheduleCurrentRange:'week',learningScheduleLastResumeAt:0,console:{error(){}},Date:{now:()=>clock},getActiveTabId:()=> 'home',getTodayString:()=> '2026-10-18',
 escapeHtml:s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;'),normalizeScheduleRange:s=>s,setScheduleRangeActive(){},setScheduleButtonsDisabled(){},scheduleRangeLabel:()=> '이번 주',renderMySchedule:p=>{nodes['exam-table'].innerHTML=JSON.stringify(p);},
 fetchMyVocabPreparation:()=>Promise.reject(Object.assign(new Error('synthetic unsupported'),{unsupportedVocabPreparation:true})),fetchMyLearningSchedule:(range,force)=>{forces.push(force);return new Promise((resolve,reject)=>pending.push({resolve,reject}));}};
 vm.createContext(ctx);
 for(const name of ['sanitizeFuturePreparationSchedule','normalizeListeningTypeCode','normalizeListeningScopeText','formatListeningScheduleText','directPreparedEntryButton','renderHomePreparationState','invalidateStudentPreparation','renderHomeVocabTask','renderHomeLearningPreview','loadHomeLearningPreview','loadMySchedule','loadExamTabOnce','refreshLearningScheduleOnResume'])vm.runInContext(extract(name),ctx);
 return {ctx,nodes,pending,forces,advance:()=>clock+=11000};
}
const day=(extra={})=>({date:'2026-10-19',displayDate:'10월 19일 월요일',className:'예시 반',hasPlan:true,vocab:[{regularText:'Day 30',schoolVocabText:'중3 동아(윤) 5–6과',groupName:'예시 단어장',displayText:'[단어장] Day 30'}],listening:{homework:'4',type:'LISTENING_DICTATION'},quiz:{scope:'관계대명사 Quiz'},homework:{text:'교재 24~27쪽',public:true},...extra});
const payload=d=>({success:true,days:[d],visibleDays:[d],nextPlan:d});
test('published words, listening, journal Quiz and homework all appear without extra reads',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day()));const s=h.nodes['home-learning-content'].innerHTML;for(const v of ['Day 30','5–6과','딕테이션','4회','관계대명사 Quiz','교재 24~27쪽'])assert.ok(s.includes(v),v);assert.equal((await settle(),h.pending.length),0);});
test('prior scope is hidden immediately before a forced current read',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day()));const work=h.ctx.loadHomeLearningPreview(true);assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/Day 30|24~27/);assert.match(h.nodes['home-learning-content'].innerHTML,/최신 계획/);await settle();assert.equal(h.forces[0],true);(await settle(),h.pending)[0].resolve(payload(day()));await work;assert.match(h.nodes['home-learning-content'].innerHTML,/Day 30/);});
test('failed read shows a retry rather than old scope or technical errors',async()=>{const h=harness();const work=h.ctx.loadHomeLearningPreview();(await settle(),h.pending)[0].reject(Error('secret-internal-error'));await work;const s=h.nodes['home-learning-content'].innerHTML;assert.match(s,/다시 확인/);assert.doesNotMatch(s,/Day 30|24~27|secret-internal|방금 확인/);});
test('backgrounding clears both displays and rejects a late response',async()=>{const h=harness();const work=h.ctx.loadHomeLearningPreview();await settle();h.nodes['exam-table'].innerHTML='OLD_SCOPE';h.ctx.document.visibilityState='hidden';await h.ctx.refreshLearningScheduleOnResume();assert.doesNotMatch(h.nodes['exam-table'].innerHTML,/OLD_SCOPE/);(await settle(),h.pending)[0].resolve(payload(day()));await work;assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/Day 30/);});
test('quick return after background still requests current data',async()=>{const h=harness();const a=h.ctx.refreshLearningScheduleOnResume();(await settle(),h.pending)[0].resolve(payload(day()));await a;h.ctx.document.visibilityState='hidden';await h.ctx.refreshLearningScheduleOnResume();h.ctx.document.visibilityState='visible';const b=h.ctx.refreshLearningScheduleOnResume();assert.equal((await settle(),h.pending.length),2);(await settle(),h.pending)[1].resolve(payload(day()));await b;});
test('latest explicit schedule intent wins against an old home response',async()=>{const h=harness(),old=h.ctx.loadHomeLearningPreview();await settle();const next=h.ctx.loadMySchedule('week');(await settle(),h.pending)[1].resolve(payload(day({vocab:[{displayText:'NEW_SCOPE'}]})));await next;(await settle(),h.pending)[0].resolve(payload(day({vocab:[{displayText:'OLD_SCOPE'}]})));await old;assert.match(h.nodes['home-learning-content'].innerHTML,/NEW_SCOPE/);assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/OLD_SCOPE/);});
test('private homework and teacher notes are not displayed',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day({homework:{text:'PRIVATE_HW',public:false},quiz:{scope:''},memo:'PRIVATE_MEMO',internal_note:'PRIVATE_NOTE'})));assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/PRIVATE_|관계대명사/);});
test('missing instructions are not falsely reported as an exemption or completion',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day({vocab:[],listening:null,preparationStatus:{vocab:'PENDING',listening:'PENDING'}})));assert.match(h.nodes['home-learning-content'].innerHTML,/안내가 아직 없습니다/);assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/듣기 면제|단어시험 없음/);h.ctx.renderHomeLearningPreview(payload(day({vocab:[],listening:null,preparationStatus:{vocab:'EXEMPT',listening:'EXEMPT'}})));assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/듣기 숙제|듣기 면제/);assert.match(h.nodes['home-learning-content'].innerHTML,/이번 수업 단어시험 없음/);});
test('closure suppresses Quiz/homework but preserves permitted listening',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day({closed:true,closure:{type:'휴원',memo:'예시'}})));const s=h.nodes['home-learning-content'].innerHTML;assert.match(s,/휴원/);assert.match(s,/딕테이션/);assert.doesNotMatch(s,/24~27|관계대명사 Quiz|Day 30/);});
test('ambiguous scope fails closed rather than showing an assignment',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day({vocab:[{vocaScopeState:'DUPLICATE',regularText:'BAD_SCOPE'}]})));assert.match(h.nodes['home-learning-content'].innerHTML,/확인이 필요/);assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/BAD_SCOPE/);});
test('task HTML is escaped and past results are excluded',async()=>{const h=harness();h.ctx.renderHomeLearningPreview(payload(day({homework:{text:'<img onerror="bad">',public:true},result:{score:'PRIVATE_SCORE'},attendance:'PRIVATE_ATTENDANCE'})));const s=h.nodes['home-learning-content'].innerHTML;assert.match(s,/&lt;img/);assert.doesNotMatch(s,/<img|PRIVATE_SCORE|PRIVATE_ATTENDANCE/);});
test('empty schedule explains the absence without fabricating a task',async()=>{const h=harness();h.ctx.renderHomeLearningPreview({days:[],visibleDays:[]});assert.match(h.nodes['home-learning-content'].innerHTML,/계획이 아직 없어요/);assert.doesNotMatch(h.nodes['home-learning-content'].innerHTML,/이번 시험 단어|방금 확인/);});
test('all nine routes remain and mobile keeps the existing full menu',async()=>{for(const route of ['home','notice','exam','report','retest','vocab','favorites','point','pointRank'])assert.ok(html.includes("goTabFromFullMenu('"+route+"')"),route);assert.match(html,/aria-label="전체 단어장"/);assert.match(css,/@media\(max-width:760px\).*nav\.app-tabs\{display:none!important\}/);assert.ok(html.indexOf('id="home-notice-content"')<html.indexOf('id="home-learning-content"'));});
test('all embedded scripts compile',async()=>{for(const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))new vm.Script(m[1]);});

test("ordinary home entry may reuse the server schedule cache",async()=>{const h=harness();const work=h.ctx.loadHomeLearningPreview(false);await settle();assert.equal(h.forces[0],false);(await settle(),h.pending)[0].resolve(payload(day()));await work;assert.match(h.nodes["home-learning-content"].innerHTML,/Day 30/);});

test('today’s test takes priority and retains each assigned slot', () => {
  const h = harness();
  const item = {regularText:'Day 12', testPlanId:'TEST_12', vocaScopeState:'CONNECTED', sourceRanges:[{}]};
  const today = day({date:'2026-10-18',vocab:[{...item,slotKey:'a'},{...item,slotKey:'b'}]});
  const next = day();
  h.ctx.renderHomeLearningPreview({nextPlan:next,days:[today,next]});
  const rendered = h.nodes['home-learning-content'].innerHTML;
  assert.match(rendered,/오늘 단어시험/);
  assert.match(rendered,/data-slot-key="a"/);
  assert.match(rendered,/data-slot-key="b"/);
  assert.doesNotMatch(rendered,/Day 30/);
});

test('a lesson without a test still shows the next scheduled vocabulary scope', () => {
  const h = harness();
  const today = day({date:'2026-10-18',vocab:[]});
  h.ctx.renderHomeLearningPreview({nextPlan:today,days:[today,day()]});
  assert.match(h.nodes['home-learning-content'].innerHTML,/예정된 단어시험.*Day 30/);
});

test('today view uses the server cache and does not erase the upcoming home card',async()=>{
  const h = harness();
  h.ctx.renderHomeLearningPreview(payload(day()));
  const work = h.ctx.loadMySchedule('today');
  await settle();assert.equal(h.forces[0],false);
  (await settle(),h.pending)[0].resolve({days:[]});
  await work;
  assert.match(h.nodes['home-learning-content'].innerHTML,/Day 30/);
});
