/* Allbarun student etymology reader. No score, homework or student-record writes. */
(function(global){
 'use strict';
 const roles=['cover','intro','story','meaning','diagram','nuance','application','quiz'];
 const keyPattern=/^\d{4}-\d{2}-\d{2}_DAY\d{3}_[A-Za-z][A-Za-z0-9_-]{0,60}\.student\.json$/;
 const prohibited=/강사용|교사용|강사에게|교사에게|교수법|학생에게|학생\s*지도|강사\s*전문성/;
 const imagePattern=/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/=]+$/;
 function validText(t,max=20000){return typeof t==='string'&&t.length<=max&&!prohibited.test(t);}
 function validLesson(d,row){return !!(d&&d.schema==='allbarun-etym-student-v1'&&d.day===row.day&&d.date===row.date&&String(d.word).toLowerCase()===row.word.toLowerCase()&&validText(d.theme,1000)&&Array.isArray(d.slides)&&d.slides.length===8&&d.slides.every((s,i)=>s&&s.role===roles[i]&&['chapter','title','keyword','body','caption'].every(k=>validText(s[k]))&&(!s.image||((i===0||i===2||i===4)&&s.image.length<=3000000&&imagePattern.test(s.image)))&&(!s.image_alt||validText(s.image_alt,1000)))&&Array.isArray(d.quiz)&&d.quiz.length===3&&d.quiz.every(q=>q&&validText(q.question)&&validText(q.explanation)&&Array.isArray(q.options)&&q.options.length>=2&&q.options.length<=5&&q.options.every(o=>validText(o,1000))&&Number.isInteger(q.answer_index)&&q.answer_index>=0&&q.answer_index<q.options.length)&&validText(d.sources,30000));}
 function mount(root,options){
  if(!root||typeof options.request!=='function'||typeof options.authorized!=='function')throw Error('ETYMOLOGY_CONFIG');
  const catalogTtl = 60_000;
  const cachedCatalogs = new Map(), catalogRequests = new Map();
  const channelTitles = {history:'시사·역사 어원', knowledge:'지식의 어원'};
  let channel = 'history';
  let gen=0,lesson=null,rows=[],page=0,answers=[],graded=false,lastFocus=null;
  function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
  function btn(txt,fn,cls){const b=el('button',cls||'ety-btn',txt);b.type='button';b.addEventListener('click',fn);return b;}
  const dialog=el('dialog','ety-reader');dialog.setAttribute('aria-labelledby','ety-heading');
  const shell=el('div','ety-shell'),head=el('header','ety-header'),title=el('h2','', '어원 10분 클래스');title.id='ety-heading';
  const closeBtn=btn('닫기',close,'ety-close');head.append(title,closeBtn);const main=el('div','ety-main');main.setAttribute('aria-live','polite');shell.append(head,main);dialog.append(shell);root.append(dialog);
  function active(g){return g===gen&&dialog.open&&options.authorized();}
  function clearView(){gen++;lesson=null;rows=[];answers=[];graded=false;page=0;main.replaceChildren();if(dialog.open)dialog.close();lastFocus=null;}
  function reset(){cachedCatalogs.clear();catalogRequests.clear();clearView();}
  function close(){const f=lastFocus;clearView();if(f&&f.isConnected)f.focus();}
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  function message(text,retry){main.replaceChildren(el('p','ety-status',text));if(retry)main.append(btn('다시 시도',retry));}
  async function open(){if(!options.authorized())return;lastFocus=document.activeElement;if(!dialog.open)dialog.showModal();channels();}
  function channels() {
    gen++;lesson=null;main.replaceChildren(el('h3','','채널 선택'));dialog.scrollTop=0;
    const list=el('div','ety-list');
    list.append(btn(channelTitles.history,()=>loadCatalog('history')),btn(channelTitles.knowledge,()=>loadCatalog('knowledge')));
    main.append(list);
  }
  function fetchCatalog(selected) {
    if (catalogRequests.has(selected)) return catalogRequests.get(selected);
    const pending = Promise.resolve().then(()=>options.request({action:'getEtymologyCatalog',channel:selected})).then(r=>{
      if(!r||!r.success||!Array.isArray(r.lessons)||(selected==='knowledge'&&r.channel!==selected))throw Error('catalog');
      const items=r.lessons.filter(x=>x&&typeof x.file==='string'&&keyPattern.test(x.file)&&/^DAY\d{3}$/.test(x.day)&&/^\d{4}-\d{2}-\d{2}$/.test(x.date)&&validText(x.word,70)&&x.file.toLowerCase().startsWith((x.date+'_'+x.day+'_'+x.word+'.student.json').toLowerCase())&&(!x.title||validText(x.title,300))).sort((a,b)=>b.date.localeCompare(a.date));
      if (catalogRequests.get(selected)===pending && options.authorized()) cachedCatalogs.set(selected,{items,time:Date.now()});
      return items;
    }).finally(()=>{if(catalogRequests.get(selected)===pending)catalogRequests.delete(selected);});
    catalogRequests.set(selected,pending);
    return pending;
  }
  async function loadCatalog(selected) {
    const g=++gen;lesson=null;channel=selected;
    const cachedCatalog=cachedCatalogs.get(selected);
    if(cachedCatalog && Date.now()-cachedCatalog.time<catalogTtl){rows=cachedCatalog.items;catalog();return;}
    message('강의 목록을 확인하고 있어요.');
    main.prepend(btn('← 채널 선택',channels,'ety-link'));
    try {
      const items=await fetchCatalog(selected);
      if(active(g)){rows=items;catalog();}
    } catch(e) {
      if(active(g)){message('강의 목록을 불러오지 못했어요.',()=>loadCatalog(selected));main.prepend(btn('← 채널 선택',channels,'ety-link'));}
    }
  }
  function catalog(){lesson=null;main.replaceChildren(btn('← 채널 선택',channels,'ety-link'));dialog.scrollTop=0;const lead=el('div','ety-intro');lead.append(el('p','ety-kicker','ALL바른 · 자율학습'),el('h3','',channelTitles[channel]),el('p','','어원, 역사, 수능 독해와 확인 문제를 한 번에.'));main.append(lead);const search=el('input','ety-search');search.type='search';search.placeholder='단어 또는 DAY 검색';search.setAttribute('aria-label','강의 검색');const list=el('div','ety-list');main.append(search,list);function draw(){list.replaceChildren();const term=search.value.trim().toLowerCase(),hits=rows.filter(r=>[r.word,r.day,r.date,r.title||''].join(' ').toLowerCase().includes(term));if(!hits.length)list.append(el('p','ety-status',term?'검색 결과가 없습니다.':'공개된 강의가 아직 없습니다.'));hits.forEach((r,i)=>{const b=btn('',()=>loadLesson(r),'ety-row');b.append(el('span','ety-day',r.day),el('span','ety-word',r.word.toUpperCase()),el('span','ety-row-meta',(r.title?r.title+' · ':'')+r.date));if(!term&&i===0)b.append(el('span','ety-latest','최신 강의'));list.append(b);});}search.addEventListener('input',draw);draw();}
  async function loadLesson(row){const g=++gen;message('강의를 불러오고 있어요.');try{const r=await options.request({action:'getEtymologyLesson',channel,file:row.file});if(!active(g))return;if(!r||!r.success||(channel==='knowledge'&&r.channel!==channel)||!validLesson(r.lesson,row))throw Error('invalid lesson');lesson=r.lesson;page=0;answers=Array(3).fill(-1);graded=false;card();}catch(e){if(active(g)){message('강의가 검증되지 않았거나 아직 준비 중입니다.',()=>loadLesson(row));main.append(btn('목록으로',catalog));}}}
  function moveCard(direction) {
    const next = page + direction;
    if (!lesson || next < 0 || next >= lesson.slides.length) return;
    page = next;
    card();
  }
  function enableCardSwipe(article) {
    let start = null;
    article.addEventListener('touchstart', event => {
      start = null;
      if (event.touches.length !== 1 || event.target.closest('button, input, label, a, summary, select, textarea')) return;
      const touch = event.touches[0];
      start = {id:touch.identifier, x:touch.clientX, y:touch.clientY};
    }, {passive:true});
    article.addEventListener('touchcancel', () => { start = null; }, {passive:true});
    article.addEventListener('touchend', event => {
      const origin = start;
      start = null;
      if (!origin || event.touches.length) return;
      const touch = Array.from(event.changedTouches).find(change => change.identifier === origin.id);
      if (!touch) return;
      const dx = touch.clientX - origin.x;
      const dy = touch.clientY - origin.y;
      if (Math.abs(dx) >= 55 && Math.abs(dx) >= Math.abs(dy) * 1.5) moveCard(dx < 0 ? 1 : -1);
    }, {passive:true});
  }
  function card(){if(!lesson||!options.authorized())return reset();const s=lesson.slides[page];main.replaceChildren();const bar=el('div','ety-bar');bar.append(btn('← 강의 목록',catalog,'ety-link'),el('span','ety-progress-text',lesson.day+' · '+(page+1)+' / 8'));const progress=el('progress','ety-progress');progress.max=8;progress.value=page+1;progress.setAttribute('aria-label','강의 진행');main.append(bar,progress);const article=el('article','ety-card '+(s.role==='cover'?'ety-cover':''));article.append(el('div','ety-kicker',s.chapter),el('h3','',s.title),el('div','ety-keyword',s.keyword));if(s.image){const figure=el('figure','ety-figure'),img=el('img','ety-image');img.alt=s.image_alt||s.caption||'교육용 삽화';img.src=s.image;figure.append(img);if(s.caption)figure.append(el('figcaption','',s.caption));article.append(figure);}s.body.split(/\n+/).forEach(p=>article.append(el('p','ety-body',p)));if(!s.image&&s.caption)article.append(el('p','ety-caption',s.caption));if(s.role==='quiz')quiz(article);enableCardSwipe(article);main.append(article);const nav=el('div','ety-nav'),prev=btn('이전',()=>moveCard(-1)),next=btn(page===7?'강의 목록':'다음',()=>{if(page<7)moveCard(1);else catalog();});prev.disabled=page===0;nav.append(prev,next);main.append(nav);const source=el('details','ety-sources');source.append(el('summary','','검증 출처'),el('pre','',lesson.sources));main.append(source);main.scrollTop=0;dialog.scrollTop=0;}
  function quiz(article){const form=el('div','ety-quiz');lesson.quiz.forEach((q,i)=>{const field=el('fieldset','ety-question');field.append(el('legend','',`${i+1}. ${q.question}`));q.options.forEach((v,j)=>{const label=el('label','ety-option'),radio=el('input');radio.type='radio';radio.name='ety-q-'+i;radio.value=String(j);radio.checked=answers[i]===j;radio.disabled=graded;radio.addEventListener('change',()=>{answers[i]=j;gradeBtn.disabled=answers.includes(-1);});label.append(radio,el('span','',v));field.append(label);});if(graded)field.append(el('p','ety-feedback',(answers[i]===q.answer_index?'정답입니다. ':'정답: '+q.options[q.answer_index]+' · ')+q.explanation));form.append(field);});const gradeBtn=btn(graded?'다시 풀기':'채점 및 해설 확인',()=>{if(graded){answers=Array(3).fill(-1);graded=false;}else{graded=true;}card();});gradeBtn.disabled=!graded&&answers.includes(-1);if(graded)form.append(el('p','ety-score',answers.filter((v,i)=>v===lesson.quiz[i].answer_index).length+' / 3'));form.append(gradeBtn);article.append(form);}
  return {open,close,reset,dialog};
 }
 global.AllbarunEtymology={mount,validLesson};
})(window);
