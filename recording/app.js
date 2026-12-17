'use strict';
const APP={version:'8.2.17',apiKey:'allbarun.rec.apiUrl',tokenKey:'allbarun.rec.token',targetDate:'',data:null,loading:false,saving:new Set(),lastLoaded:0};
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function toast(message){const node=$('toast');node.textContent=message;node.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove('show'),2600)}
function setSync(text,kind=''){const node=$('sync-state');node.textContent=text;node.className='pill '+kind}
function apiUrl(){return localStorage.getItem(APP.apiKey)||''}
function token(){return localStorage.getItem(APP.tokenKey)||''}
function requestId(prefix='REC'){if(globalThis.crypto?.randomUUID)return prefix+'_'+crypto.randomUUID();return`${prefix}_${Date.now()}_${Math.random().toString(16).slice(2)}`}
function isWriteAction(action){return /^(?:opsSaveOne|opsAcceptBeforeDeadline|opsPublishDate|setClassEnabled)$/.test(String(action||''))}
function isSessionError(message){return /로그인이 필요|세션이 (?:만료|유효하지)|다시 로그인/.test(String(message||''))}
function resetSetupCopy(){const title=$('setup-title'),note=$('setup-note');if(title)title.textContent='녹음체크 서버 연결';if(note)note.textContent='Apps Script 웹앱 실행 주소와 관리자 PIN을 입력하세요. 기존 주소는 그대로 사용합니다.'}
function requireSessionLogin(message){localStorage.removeItem(APP.tokenKey);const url=$('api-url'),pin=$('admin-pin'),modal=$('setup-modal'),title=$('setup-title'),note=$('setup-note');if(url)url.value=apiUrl();if(pin)pin.value='';if(title)title.textContent='세션 만료 · 다시 로그인';if(note)note.textContent='서버 주소는 유지했습니다. 기존 관리자 PIN을 입력하면 바로 다시 연결됩니다.';if(modal)modal.classList.add('show');setSync('로그인 필요','error');const error=new Error(message||'세션이 만료되었습니다. 다시 로그인하세요.');error.authRequired=true;return error}
async function api(action,payload={},override={}){const url=override.url||apiUrl();if(!url)throw new Error('서버 주소가 설정되지 않았습니다.');if(!navigator.onLine)throw new Error('인터넷 연결이 없어 서버에 연결할 수 없습니다.');const write=isWriteAction(action),id=override.requestId||payload.requestId||(write?requestId():''),safePayload=id?{...payload,requestId:id}:payload,body={action,payload:safePayload,token:override.token===undefined?token():override.token,pin:override.pin||''},timeoutMs=Number(override.timeoutMs||(write?45000:45000)),controller=new AbortController();let slow=false;const slowTimer=setTimeout(()=>{slow=true;override.onSlow?.()},12000),timer=setTimeout(()=>controller.abort(),timeoutMs);try{const response=await fetch(url,{method:'POST',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(body),signal:controller.signal,keepalive:action==='opsSaveOne',cache:'no-store'});const text=await response.text();let json;try{json=JSON.parse(text)}catch(_){throw new Error('서버 응답을 읽지 못했습니다. 배포 주소와 권한을 확인하세요.')}if(!json.success){const message=json.error?.message||'요청에 실패했습니다.';if(action!=='login'&&isSessionError(message))throw requireSessionLogin(message);const error=new Error(message);error.serverRejected=true;throw error}return json.data}catch(error){if(error?.name==='AbortError'){const delayed=new Error(`서버 응답이 ${Math.round(timeoutMs/1000)}초를 넘었습니다. ${write?'저장 성공 여부를 자동으로 다시 확인합니다.':'기존 화면은 유지합니다.'}`);delayed.uncertain=write;delayed.requestId=id;throw delayed}throw error}finally{clearTimeout(timer);clearTimeout(slowTimer);if(slow)override.onRecovered?.()}}
function updateNetwork(){const online=navigator.onLine,node=$('network-state');node.textContent=online?'온라인':'오프라인';node.className='pill '+(online?'':'offline');document.querySelectorAll('input[type=checkbox],.override-btn').forEach(el=>{if(!online)el.disabled=true})}
function ensureConnected(){if(!apiUrl()||!token()){$('api-url').value=apiUrl();$('setup-modal').classList.add('show');return false}$('setup-modal').classList.remove('show');return true}
async function connectServer(){const url=$('api-url').value.trim(),pin=$('admin-pin').value.trim();if(!url||!pin){toast('주소와 PIN을 입력하세요.');return}setSync('연결 중','saving');try{const login=await api('login',{}, {url,pin,token:''});localStorage.setItem(APP.apiKey,url);localStorage.setItem(APP.tokenKey,login.token);$('admin-pin').value='';$('setup-modal').classList.remove('show');resetSetupCopy();toast('연결했습니다.');APP.targetDate='';await loadData(true);scheduleRecordingResume(0)}catch(error){setSync('연결 오류','error');toast(error.message)}}
function closeSetupIfConnected(){if(apiUrl()&&token())$('setup-modal').classList.remove('show')}
function openConnectionSettings(){closeSettings();resetSetupCopy();$('api-url').value=apiUrl();$('admin-pin').value='';$('setup-modal').classList.add('show')}
function openSettings(){$('settings-modal').classList.add('show')}
function closeSettings(){$('settings-modal').classList.remove('show')}
function renderReadTiming(data,elapsedMs,error){
 const node=$('read-timing');if(!node)return;
 const ms=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0?`${Math.round(value)} ms`:'미제공';
 const timing=data?.serverTiming;
 const lines=[`브라우저 대기: ${ms(elapsedMs)}`,error?'결과: 조회 실패 (서버 단계 시간 미확인)':'결과: 조회 성공'];
 if(!error&&timing){
  lines.push('아래 수치는 응답 생성 시점의 서버 측정값입니다. 캐시 응답이면 이번 요청 처리 시간이 아닙니다.',`서버 합계: ${ms(timing.totalMs)}`,`후보 날짜: ${ms(timing.candidateMs)}`,`대상 범위: ${ms(timing.targetSnapshotMs)}`,`제출 조회: ${ms(timing.checksMs)}`,`화면 자료 조합: ${ms(timing.assembleMs)}`,`보정 처리: ${ms(timing.catchUpMs)}`,`후보 캐시: ${timing.candidateCacheHit===true?'사용':timing.candidateCacheHit===false?'미사용':'미제공'}`);
  const prefetch=timing.candidatePrefetchTiming;
  if(prefetch?.scope==='REQUEST_CANDIDATE_BUILD'){
   const calls=Number.isSafeInteger(prefetch.calls)&&prefetch.calls>=0?prefetch.calls:'미제공';
   lines.push(`후보 생성 구간: 요청 내 ${calls}회 누적 (스냅샷 측정과 겹치므로 합산하지 않습니다.)`);
   if(calls===0)lines.push('후보 생성 미실행 · 캐시 응답 또는 측정 미실행');
   else for(const [key,label] of [['dateDiscovery','후보 날짜 발견'],['planPrefetch','계획 행 선조회'],['batchPrefetch','녹음 배치 행 선조회'],['snapshotAssembly','후보 스냅샷 조립']])lines.push(`${label}: ${ms(prefetch.milliseconds?.[key])}`);
  }
  const stages=timing.snapshotStageTiming;
  if(stages?.scope==='REQUEST_UNCACHED_SNAPSHOTS'){
   const calls=Number.isSafeInteger(stages.calls)&&stages.calls>=0?stages.calls:'미제공';
   lines.push(`대상 계산 구간: 요청 내 비캐시 계산 ${calls}회 누적 (선택 날짜 단독 시간이 아닙니다.)`);
   for(const [key,label] of [['inputs','기본 자료·계획 조회'],['plans','반·계획 대상 판정'],['eligibility','학생·결석·배정 구성'],['roster','교재 자료 조회'],['bookIndexes','반·이전 수업·정렬 구성'],['classAssembly','면제·휴원 결과 조합']])lines.push(`${label}: ${ms(stages.milliseconds?.[key])}`);
  }
 }
 node.textContent=lines.join('\n');
}
async function loadData(force=false,targetDate=APP.targetDate,verifyPending=false){if(!ensureConnected()||APP.loading||(APP.saving.size&&!(verifyPending&&APP.saving.size===1)))return null;APP.loading=true;const readStarted=performance.now();setSync('서버 확인 중','saving');try{const data=await api('opsDashboard',{targetDate,force,readOnly:true,readOnlyCandidateCache:true},{onSlow:()=>setSync('조회 지연 · 기존 화면 유지','error')});if(!data||!/^\d{4}-\d{2}-\d{2}$/.test(data.targetDate)||(targetDate&&data.targetDate!==targetDate))throw new Error('요청한 날짜와 응답 날짜가 다릅니다. 기존 화면을 유지합니다.');APP.data=data;APP.targetDate=data.targetDate;APP.lastLoaded=Date.now();render(data);renderReadTiming(data,performance.now()-readStarted,false);setSync('저장 준비','');return data}catch(error){renderReadTiming(null,performance.now()-readStarted,true);if(error.authRequired){toast('세션이 만료되었습니다. 기존 PIN으로 다시 로그인하세요.')}else if(APP.data){setSync('조회 지연 · 기존 화면 유지','error');toast(error.message)}else{renderError(error);setSync('오류','error')}return null}finally{APP.loading=false;updateNetwork()}}
function renderError(error){const banner=$('notice-banner');banner.className='notice-banner error';$('notice-title').textContent='불러오기 실패';$('notice-detail').textContent=error.message;$('classes').innerHTML='';$('empty').hidden=false;$('empty').textContent='서버 데이터를 확인하지 못했습니다. 설정에서 연결 상태를 확인하세요.'}
function render(data){renderDates(data.candidates||[]);renderSummary(data);renderClasses(data.classes||[]);$('now-label').textContent=`${data.targetLabel} · 서버 ${data.lastAuthoritativeReadAt}`;$('authoritative-read').textContent=`CoreDB 최종 확인 ${data.lastAuthoritativeReadAt} · ${data.sourceOfTruth}`}
function renderDates(items){$('date-strip').innerHTML=items.map(item=>`<button type="button" class="date-chip ${item.date===APP.targetDate?'active':''}" onclick="selectDate('${esc(item.date)}')">${esc(item.shortLabel)}<span class="tiny">${item.studentCount}명</span></button>`).join('')}
async function selectDate(date){if(APP.loading||APP.saving.size||date===APP.targetDate)return;await loadData(false,date)}
function renderSummary(data){$('m-total').textContent=data.totalStudents;$('m-received').textContent=data.totalReceived;const pending=data.deadlinePassed?data.totalMissing:data.totalUnknown;$('m-pending').textContent=pending;$('m-pending-label').textContent=data.deadlinePassed?'미제출':'미확인';$('deadline-badge').textContent=data.deadlinePassed?'15시 마감 완료':`마감 ${data.deadlineAt.slice(11)}`;const notice=data.notice||{};const banner=$('notice-banner');if(!data.totalStudents){banner.className='notice-banner neutral';$('notice-title').textContent='녹음 대상 없음';$('notice-detail').textContent=data.exemptReason||'선택 날짜에는 대상이 없습니다.'}else if(notice.pending){banner.className='notice-banner neutral';$('notice-title').textContent='녹음 체크 저장 완료';$('notice-detail').textContent='공지 반영 중입니다.'}else if(notice.complete){banner.className='notice-banner complete';$('notice-title').textContent='전원 제출 완료';$('notice-detail').textContent=notice.active?'학생웹앱과 운영센터에 완료 공지가 노출 중입니다.':`완료 공지는 ${data.noticeStartAt}부터 ${data.noticeEndAt}까지 노출됩니다.`}else if(notice.active){banner.className='notice-banner missing';$('notice-title').textContent=`미제출·미확인 ${notice.missing}명`;$('notice-detail').textContent='체크 저장 성공 시 공지 명단에서 즉시 제외됩니다.'}else{banner.className='notice-banner future';$('notice-title').textContent=`확인 대기 ${notice.missing}명`;$('notice-detail').textContent=`공지는 ${data.noticeStartAt}부터 노출됩니다.`}}
function renderClasses(classes){const root=$('classes'),empty=$('empty');root.innerHTML=classes.map(renderClass).join('');empty.hidden=classes.length>0;if(!classes.length)empty.textContent='선택 날짜에는 표시할 녹음 대상이 없습니다.'}
function recordingClassScopeLabel(cls){const students=cls.students||[],scoped=students.filter(st=>Object.prototype.hasOwnProperty.call(st,'scopeSource')).length;return scoped?(scoped===students.length?'학생별 확정 범위는 아래에서 확인하세요':'일부 학생 범위 확인 필요'):(cls.vocabSummary||'단어범위 확인 필요')}
function renderClass(cls){return `<section class="class-card" data-class-id="${esc(cls.classId)}"><div class="class-head"><div><h2>${esc(cls.className)}</h2><p>${esc(recordingClassScopeLabel(cls))}</p>${cls.canCheck?'':`<div class="open-info">확인 가능: ${esc(cls.openLabel)}</div>`}</div><div class="count">${cls.receivedCount}/${cls.students.length}</div></div><div class="student-list">${cls.students.map(st=>renderStudent(cls,st)).join('')}</div></section>`}
function renderStudentScope(student){if(!Object.prototype.hasOwnProperty.call(student,'scopeSource'))return '';const source=student.scopeSource,label=source==='SAVED'?'저장 당시 범위':source==='CURRENT'?'현재 확정 범위':'범위 확인 필요';const text=String(student.vocabSummary||'').trim();return `<span class="student-scope"><span class="scope-label">${esc(label)}</span> · ${esc(text||(source==='CURRENT'?'확정 단어 범위 없음':'범위 확인 필요'))}</span>`}
function renderStudent(cls,student){const key=`${cls.classId}|${student.studentId}`,received=student.status==='RECEIVED',missing=student.status==='MISSING',disabled=!student.canCheck||!navigator.onLine;const className=['student',received?'received':'',missing?'missing':'',disabled&&!received?'locked':''].filter(Boolean).join(' ');const state=received?`제출${student.savedAt?' · '+student.savedAt:''}`:(missing?'미제출 확정':(student.canCheck?'미확인':`${student.openLabel}부터`));const override=student.canAcceptBeforeDeadline?`<button class="override-btn" type="button" onclick="acceptBeforeDeadline(event,'${esc(cls.classId)}','${esc(student.studentId)}','${esc(student.name)}')">마감 전 제출 인정</button>`:'';return `<label class="${className}" data-key="${esc(key)}"><input type="checkbox" ${received?'checked':''} ${disabled?'disabled':''} onchange="saveOne(this,'${esc(cls.classId)}','${esc(student.studentId)}')"><div class="student-main"><div class="name-line"><span class="name">${esc(student.name)}</span>${student.plannedAbsence?'<span class="badge absence">예정결석</span>':''}</div>${renderStudentScope(student)}<span class="state">${esc(state)}</span></div>${override}</label>`}
function findStudent(classId,studentId){for(const cls of APP.data?.classes||[]){if(cls.classId===classId)return cls.students.find(st=>st.studentId===studentId)}return null}
function recalcLocalClasses(){for(const cls of APP.data?.classes||[]){cls.receivedCount=cls.students.filter(st=>st.status==='RECEIVED').length;cls.missingCount=cls.students.filter(st=>st.status==='MISSING').length;cls.unknownCount=cls.students.filter(st=>st.status==='UNKNOWN').length}}
function renderClassCounts(){const classes=new Map((APP.data?.classes||[]).map(cls=>[String(cls.classId),cls]));document.querySelectorAll('.class-card[data-class-id]').forEach(card=>{const cls=classes.get(card.dataset.classId),count=card.querySelector('.count');if(cls&&count)count.textContent=`${cls.receivedCount}/${cls.students.length}`})}
function applySummary(summary,notice){if(!APP.data)return;APP.data.totalStudents=summary.total;APP.data.totalReceived=summary.received;if(APP.data.deadlinePassed)APP.data.totalMissing=summary.missing;else APP.data.totalUnknown=summary.missing;APP.data.notice=notice||summary.notice;recalcLocalClasses();renderSummary(APP.data);renderClassCounts()}
async function verifyUncertainSave(classId,studentId,desired,name){setSync('저장 결과 다시 확인 중','saving');const data=await loadData(true,APP.targetDate,true),current=findStudent(classId,studentId),confirmed=!!data&&current&&current.received===desired;if(confirmed){setSync('저장 확인 완료','');toast(`${name} 저장을 CoreDB에서 확인했습니다.`)}else{setSync('저장 확인 필요','error');toast(`${name} 저장 상태를 확인하지 못했습니다. 화면의 다시 읽기를 눌러 확인하세요.`)}return confirmed}
function applySavedStudentScope(row,student,result){if(!Object.prototype.hasOwnProperty.call(result,'scope'))return;const s=result.scope,valid=s&&['SAVED','SAVED_UNRESOLVED'].includes(s.scopeSource)&&typeof s.vocabSummary==='string'&&Array.isArray(s.testPlanIds)&&s.testPlanIds.every(id=>typeof id==='string'&&id.trim());Object.assign(student,valid?{scopeSource:s.scopeSource,vocabSummary:s.vocabSummary,testPlanIds:s.testPlanIds.slice()}:{scopeSource:'SAVED_UNRESOLVED',vocabSummary:'',testPlanIds:[]});const existing=row.querySelector('.student-scope'),html=renderStudentScope(student);if(existing)existing.outerHTML=html;else row.querySelector('.student-main')?.insertAdjacentHTML('beforeend',html)}
function confirmStudentSave(row, state, student, result) {
  student.status = result.status;
  student.received = result.received;
  student.savedAt = result.received ? result.savedAt : '';
  student.revision = result.revision;
  applySavedStudentScope(row, student, result);
  row.classList.toggle('received', result.received);
  row.classList.toggle('missing', false);
  state.textContent = result.received ? `제출 · ${result.savedAt}` : '미확인';
  applySummary(result.summary, result.notice);
  setSync('저장 완료', '');
  toast(`${student.name} 저장 완료`);
}

const SAVE_QUEUE_PREFIX = 'allbarun.rec.pending.v1.';
let resumeTimer;
const queueRetryAt = new Map();
const queueRetryDelay = new Map();

function queuedRecordingSaves() {
  const url = apiUrl();
  const records = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(SAVE_QUEUE_PREFIX)) continue;
      const record = JSON.parse(localStorage.getItem(key));
      if (record?.url === url && record.payload?.requestId &&
          key === SAVE_QUEUE_PREFIX + record.payload.requestId) records.push(record.payload);
    }
  } catch (error) {
    setSync('기기 저장 목록을 읽을 수 없습니다', 'error');
  }
  return records;
}

function scheduleRecordingResume(delay = 4000) {
  clearTimeout(resumeTimer);
  if (!navigator.onLine || document.hidden || !token()) return;
  resumeTimer = setTimeout(resumeRecordingSaves, delay);
}

async function resumeRecordingSaves() {
  if (!navigator.onLine || document.hidden || !token()) return;
  const records = queuedRecordingSaves();
  if (!records.length) return;
  if (APP.loading || APP.saving.size) {
    scheduleRecordingResume();
    return;
  }
  const now = Date.now();
  const payload = records.find(item => (queueRetryAt.get(item.requestId)||0) <= now);
  if (!payload) {
    scheduleRecordingResume(Math.min(...records.map(item => queueRetryAt.get(item.requestId))) - now);
    return;
  }
  const key = payload.classId+'|'+payload.studentId;
  const current = payload.targetDate === APP.targetDate;
  const row = current && document.querySelector('.student[data-key="'+CSS.escape(key)+'"]');
  const input = row ? row.querySelector('input') : null;
  if (input) input.checked = payload.received;
  await sendQueuedRecordingSave(payload, input);
}

async function saveOne(input, classId, studentId) {
  const key = classId+'|'+studentId;
  if (APP.loading || APP.saving.has(key)) {
    input.checked = !input.checked;
    return;
  }
  const student = findStudent(classId, studentId);
  const desired = input.checked;
  if (!student) {
    input.checked = !desired;
    return;
  }
  const queued = queuedRecordingSaves().find(item => item.targetDate === APP.targetDate &&
    item.classId === classId && item.studentId === studentId);
  if (queued) {
    input.checked = queued.received;
    scheduleRecordingResume(0);
    return;
  }
  if (typeof student.revision !== 'string') {
    input.checked = !desired;
    setSync('서버 상태를 다시 읽어 주세요', 'error');
    return;
  }
  const payload = {targetDate: APP.targetDate, classId, studentId, received: desired,
    requestId: requestId('REC_SAVE'), expectedRevision: student.revision, durable: true};
  try {
    localStorage.setItem(SAVE_QUEUE_PREFIX+payload.requestId, JSON.stringify({url:apiUrl(),payload}));
  } catch (error) {
    input.checked = !desired;
    setSync('기기에 저장하지 못했습니다', 'error');
    toast('기기 저장 공간을 확인하고 다시 체크하세요.');
    return;
  }
  await sendQueuedRecordingSave(payload, input);
}

// A concurrent write blocks dashboard reads. The last writer owns the refresh.
let refreshAfterWrites = false;
async function finishRecordingWrite(key, refresh) {
  APP.saving.delete(key);
  if (refresh) refreshAfterWrites = true;
  if (APP.saving.size || !refreshAfterWrites) return;
  refreshAfterWrites = false;
  await loadData(true, APP.targetDate);
}

async function sendQueuedRecordingSave(payload, input) {
  const {classId, studentId, requestId:id} = payload;
  const key = classId+'|'+studentId;
  if (APP.saving.has(key)) return;
  const row = input?.closest('.student');
  const state = row?.querySelector('.state');
  const student = row ? findStudent(classId, studentId) : null;
  const showState = text => { if (state) state.textContent = text; };
  const dequeue = () => {
    localStorage.removeItem(SAVE_QUEUE_PREFIX+id);
    queueRetryAt.delete(id);
    queueRetryDelay.delete(id);
  };
  let refresh = false;
  APP.saving.add(key);
  if(input) input.disabled = true;
  row?.classList.add('pending');
  showState('기기 저장됨 · 서버 전송 중…');
  setSync('서버 저장 중', 'saving');
  try {
    console.info(JSON.stringify({event:'recording_app_sent',requestId:id,time:Date.now()}));
    const result = await api('opsSaveOne', payload, {requestId:id, onSlow: () => {
      showState('기기 저장됨 · 서버 확인 중…');
      setSync('서버 확인 중', 'saving');
    }});
    if (result?.conflict) {
      dequeue();
      if (input) input.checked = result.received;
      showState('다른 변경이 먼저 저장됨');
      setSync('서버에서 새 상태 확인 중', 'error');
      toast('다른 변경이 먼저 저장되어 최신 상태를 불러옵니다.');
      refresh = true;
    } else if (result?.ok === true && result.targetDate === payload.targetDate &&
               result.classId === classId && result.studentId === studentId &&
               result.received === payload.received) {
      dequeue();
      if (student) {
        confirmStudentSave(row, state, student, result);
        requestAnimationFrame(() => requestAnimationFrame(() => {
          console.info(JSON.stringify({event:'recording_app_painted',requestId:id,time:Date.now()}));
        }));
      }
      else setSync('대기 중이던 체크 저장 완료', '');
    } else {
      throw new Error('저장 결과를 확인하지 못했습니다.');
    }
  } catch (error) {
    if (error.serverRejected && /마감 이후|확인은 .*부터|INVALID_RECORDING_SAVE|대상이 아닙니다/.test(error.message)) {
      dequeue();
      if(input) input.checked = Boolean(student?.received);
      showState('서버가 체크를 거부했습니다');
      setSync('저장 실패', 'error');
      toast(error.message);
    } else {
      showState('기기 저장됨 · 재전송 대기');
      setSync('기기 저장됨 · 재전송 대기', 'saving');
      const delay = Math.min(60000, (queueRetryDelay.get(id)||2000)*2);
      queueRetryDelay.set(id, delay);
      queueRetryAt.set(id, Date.now()+delay);
    }
  } finally {
    const pending = queuedRecordingSaves().some(item => item.requestId === id);
    if (input?.isConnected) input.disabled = pending || !student?.canCheck || !navigator.onLine;
    if (!pending) row?.classList.remove('pending');
    await finishRecordingWrite(key, refresh);
    if (queuedRecordingSaves().length) scheduleRecordingResume(0);
  }
}
async function acceptBeforeDeadline(event,classId,studentId,name){event.preventDefault();event.stopPropagation();const key=`${classId}|${studentId}`;if(APP.loading||APP.saving.has(key))return;if(!confirm(`${name} 학생이 15시 전에 실제 제출한 것을 확인했습니까?\n이 작업은 마감 후 예외 인정으로 기록됩니다.`))return;const button=event.currentTarget,id=requestId('REC_ACCEPT');let refresh=false;APP.saving.add(key);button.disabled=true;setSync('예외 인정 저장 중','saving');try{const result=await api('opsAcceptBeforeDeadline',{targetDate:APP.targetDate,classId,studentId,requestId:id},{requestId:id,onSlow:()=>setSync('예외 인정 확인 중','saving')});toast(`${name} 마감 전 제출 인정 완료`);applySummary(result.summary,result.notice);refresh=true}catch(error){if(error.uncertain)await verifyUncertainSave(classId,studentId,true,name);else{setSync('저장 실패','error');toast(error.message);button.disabled=false}}finally{await finishRecordingWrite(key,refresh)}}
async function readServerAgain(){setSync('다시 읽는 중','saving');const data=await loadData(true,APP.targetDate);if(data)toast('CoreDB 상태를 다시 확인했습니다.')}
async function runAudit(){const out=$('audit-result');out.textContent='진단 중…';try{const result=await api('opsAuditDate',{targetDate:APP.targetDate});out.textContent=JSON.stringify(result,null,2)}catch(error){out.textContent='진단 실패: '+error.message}}
window.addEventListener('online',()=>{updateNetwork();loadData(true,APP.targetDate).finally(()=>scheduleRecordingResume(0))});window.addEventListener('offline',updateNetwork);document.addEventListener('visibilitychange',()=>{if(!document.hidden){scheduleRecordingResume(0);if(Date.now()-APP.lastLoaded>180000)loadData(false,APP.targetDate)}});
if('serviceWorker'in navigator){navigator.serviceWorker.register('sw.js').then(reg=>reg.update()).catch(()=>{})}
updateNetwork();if(ensureConnected())loadData(false).finally(()=>scheduleRecordingResume(0));
