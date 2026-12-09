const CACHE='allbarun-recording-v8216-background-check';
const ASSETS=['./','index.html','styles.css','app.js?v=8.2.16','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('allbarun-recording-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{if(event.request.method==='POST'&&self.registration.sync&&recordingSaveUrl(new URL(event.request.url))){
  event.respondWith(recordingSaveFetch(event.request));
  return;
}if(event.request.method!=='GET')return;const url=new URL(event.request.url);const shell=event.request.mode==='navigate'||/\/(index\.html|app\.js|styles\.css|manifest\.webmanifest)$/.test(url.pathname);if(shell){event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}).catch(()=>caches.match(event.request).then(hit=>hit||caches.match('index.html'))));return}event.respondWith(caches.match(event.request).then(hit=>hit||fetch(event.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));return response}))) });

const SAVE_SYNC='recording-check-sync-v1';
const SAVE_DB='recording-check-background-v1';
const activeSaves=new Map();

function saveDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(SAVE_DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('requests',{keyPath:'id'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}

async function saveRecords(mode,operation){
  const db=await saveDatabase();
  try{
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('requests',mode);
      const request=operation(tx.objectStore('requests'));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
}

function recordingSaveUrl(url){
  return url.origin==='https://script.google.com'&&/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname);
}

function recordingSaveRecord(url,body){
  const input=JSON.parse(body);
  if(input.action!=='opsSaveOne'||input.payload?.durable!==true||
     !/^REC_SAVE_[A-Za-z0-9_-]{12,96}$/.test(input.payload.requestId)||
     typeof input.token!=='string'||!input.token||input.pin)return null;
  return {id:input.payload.requestId,url,body};
}

async function saveResultIsTerminal(response,record){
  if(!response.ok)return false;
  let json;
  try{json=await response.clone().json();}catch{return false;}
  if(!json.success){
    return /로그인이 필요|세션이 (?:만료|유효하지)|다시 로그인|마감 이후|확인은 .*부터|INVALID_RECORDING_SAVE|대상이 아닙니다/.test(json.error?.message||'');
  }
  const sent=JSON.parse(record.body).payload;
  const result=json.data;
  return result?.targetDate===sent.targetDate&&result.classId===sent.classId&&result.studentId===sent.studentId&&
    (result.conflict===true||(result.ok===true&&result.received===sent.received&&result.requestId===sent.requestId));
}

function sendBackgroundSave(record,request){
  if(activeSaves.has(record.id))return activeSaves.get(record.id);
  const work=(async()=>{
    const response=await (request?fetch(request):fetch(record.url,{
      method:'POST',redirect:'follow',headers:{'Content-Type':'text/plain;charset=utf-8'},body:record.body,cache:'no-store'
    }));
    const terminal=await saveResultIsTerminal(response,record);
    if(terminal)await saveRecords('readwrite',store=>store.delete(record.id)).catch(()=>{});
    return {response,terminal};
  })();
  activeSaves.set(record.id,work);
  work.then(()=>activeSaves.delete(record.id),()=>activeSaves.delete(record.id));
  return work;
}

async function recordingSaveFetch(request){
  let record;
  try{record=recordingSaveRecord(request.url,await request.clone().text());}catch{}
  if(!record||!self.registration.sync)return fetch(request);
  // Hold the sync event until IndexedDB commits. On failure, keep the original fast path.
  try{await saveRecords('readwrite',store=>store.put(record));}catch{return fetch(request);}
  const send=sendBackgroundSave(record,request);
  const register=self.registration.sync.register(SAVE_SYNC).catch(()=>{});
  const [result]=await Promise.all([send,register]);
  return result.response.clone();
}

self.addEventListener('sync',event=>{
  if(event.tag!==SAVE_SYNC)return;
  event.waitUntil((async()=>{
    const queued=await saveRecords('readonly',store=>store.getAll());
    let retry=false;
    for(const record of queued){
      if(!recordingSaveUrl(new URL(record.url))){
        await saveRecords('readwrite',store=>store.delete(record.id));
        continue;
      }
      try{
        const {terminal}=await sendBackgroundSave(record);
        if(!terminal)retry=true;
      }catch{retry=true;}
    }
    if(retry)throw Error('Recording save still pending');
  })());
});
