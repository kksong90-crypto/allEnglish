import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';import {test} from 'node:test';
const source=fs.readFileSync(new URL('../recording/app.js',import.meta.url),'utf8');
function harness({loading=false,saving=[]}={}){
 const calls=[],APP={loading,saving:new Set(saving),targetDate:'2026-10-06',data:{targetDate:'2026-10-06',classes:[]}},student={name:'Synthetic',received:false,canCheck:true};
 let resolve;const response=new Promise(r=>resolve=r);const state={textContent:''},row={querySelector:()=>state,classList:{add(){},remove(){},toggle(){}}},input={checked:true,isConnected:true,closest:()=>row};
 const ctx={APP,Date,Error,navigator:{onLine:true},ensureConnected:()=>true,setSync(){},toast(){},render(){},renderError(){},updateNetwork(){},confirm:()=>true,requestId:()=> 'SYNTHETIC',findStudent:()=>student,applySummary(){},api:async(action,payload)=>{calls.push({action,payload});return response;}};
 Object.assign(ctx,{performance,renderReadTiming(){},$:()=>({textContent:''})});
 // Run the actual multiline handlers, replacing only the external dependencies.
 const storage=new Map();
 const localStorage={get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const runtime=vm.createContext({localStorage,document:{hidden:false},clearTimeout(){},setTimeout(){},requestAnimationFrame:fn=>fn(),...ctx});
 const end=source.indexOf("window.addEventListener('online'");
 assert.ok(end>source.indexOf('async function acceptBeforeDeadline('));
 vm.runInContext(source.slice(0,end)+'\n;globalThis.runtimeApp=APP;',runtime);
 Object.assign(runtime.runtimeApp,APP);
 Object.assign(runtime,ctx);
 student.revision='v1';
 return {ctx:runtime,APP:runtime.runtimeApp,calls,input,resolve,student,event:{preventDefault(){},stopPropagation(){},currentTarget:{disabled:false}}};
}
test('a date read in progress cannot accept a student write',async()=>{const h=harness({loading:true});const p=h.ctx.saveOne(h.input,'C','S');h.resolve({summary:{}});await p;assert.equal(h.calls.length,0);assert.equal(h.input.checked,false);});
test('background read cannot recreate rows while a student write is pending',async()=>{const h=harness({saving:['C|S']});const p=h.ctx.loadData(true);h.resolve({targetDate:'2026-10-06',classes:[]});await p;assert.equal(h.calls.length,0);});
test('exception acknowledgement prevents date switches and duplicate writes',async()=>{const h=harness();const p=h.ctx.acceptBeforeDeadline(h.event,'C','S','Synthetic'),d=h.ctx.selectDate('2026-10-07'),s=h.ctx.saveOne(h.input,'C','S');const early=h.calls.slice();h.resolve({targetDate:'2026-10-06',summary:{}});await Promise.all([p,d,s]);assert.equal(early.length,1);assert.equal(early[0].action,'opsAcceptBeforeDeadline');assert.equal(h.APP.targetDate,'2026-10-06');assert.equal(h.APP.saving.size,0);});
test('exception acknowledgement cannot start while another date is loading',async()=>{const h=harness({loading:true});const p=h.ctx.acceptBeforeDeadline(h.event,'C','S','Synthetic');h.resolve({targetDate:'2026-10-06',summary:{}});await p;assert.equal(h.calls.length,0);});
test('uncertain single write retains an explicit read-back route',async()=>{const h=harness({saving:['C|S']});const p=h.ctx.verifyUncertainSave('C','S',false,'Synthetic');assert.equal(h.calls.length,1);assert.equal(h.calls[0].action,'opsDashboard');h.resolve({targetDate:'2026-10-06',classes:[]});assert.equal(await p,true);});

test('overlapping conflict waits for the last write then reads back once',async()=>{
 const h=harness(),pending=[];
 h.ctx.api=(action,payload)=>{
  h.calls.push({action,payload});
  if(action==='opsDashboard')return Promise.resolve({targetDate:h.APP.targetDate,classes:[]});
  return new Promise(resolve=>pending.push(resolve));
 };
 const a=h.ctx.sendQueuedRecordingSave({classId:'C',studentId:'A',requestId:'a',targetDate:h.APP.targetDate,received:true},null);
 const b=h.ctx.sendQueuedRecordingSave({classId:'C',studentId:'B',requestId:'b',targetDate:h.APP.targetDate,received:true},null);
 pending[0]({conflict:true,received:false});await a;
 assert.equal(h.calls.length,2);
 pending[1]({ok:true,classId:'C',studentId:'B',targetDate:h.APP.targetDate,received:true});await b;
 assert.deepEqual(h.calls.map(x=>x.action),['opsSaveOne','opsSaveOne','opsDashboard']);
 assert.equal(h.calls[2].payload.targetDate,'2026-10-06');
 assert.equal(h.APP.saving.size,0);
});
test('lost response keeps the original request and revision for retry',async()=>{
 const h=harness();
 h.ctx.api=async()=>{throw new Error('offline')};
 await h.ctx.saveOne(h.input,'C','S');
 const queue=h.ctx.queuedRecordingSaves();
 assert.equal(queue.length,1);
 assert.equal(queue[0].expectedRevision,'v1');
 assert.equal(queue[0].requestId,'SYNTHETIC');
 assert.equal(queue[0].durable,true);
 assert.equal(h.APP.saving.size,0);
});
test('two conflicts and an exception acknowledgement share the final refresh in either order',async()=>{
 for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,1,0],[2,0,1]]){
  const h=harness(),pending=[];
  h.ctx.api=(action,payload)=>{
   h.calls.push({action,payload});
   if(action==='opsDashboard')return Promise.resolve({targetDate:h.APP.targetDate,classes:[]});
   return new Promise(resolve=>pending.push(resolve));
  };
  const saves=['A','B'].map(studentId=>h.ctx.sendQueuedRecordingSave({classId:'C',studentId,requestId:studentId,targetDate:h.APP.targetDate,received:true},null));
  saves.push(h.ctx.acceptBeforeDeadline(h.event,'C','D','Synthetic'));
  for(const i of order){
   pending[i](i===2?{summary:{}}:{conflict:true,received:false});
   await saves[i];
   assert.equal(h.calls.length,i===order[2]?4:3);
  }
  assert.equal(h.calls[3].action,'opsDashboard');
  assert.equal(h.APP.saving.size,0);
 }
});
