import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const source=readFileSync(new URL('../public/js/canvas.js',import.meta.url),'utf8');
const until=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,5))}throw Error('Canvas UI did not settle')};
function boot(mode='private'){
 const dom=new JSDOM('<div id="session-canvas"></div>',{url:'https://session.test',runScripts:'dangerously',pretendToBeVisual:true}),w=dom.window,data=new Map([['sb.canvasSync',false]]),records=new Map();let calls=0;
 w.SessionWorkspace={mode};w.SessionCloud={user:{id:'owner'}};w.recall=(k,d)=>data.get(k)??d;w.store=(k,v)=>data.set(k,JSON.parse(JSON.stringify(v)));w.tasks=[];w.T=id=>records.get(id);w.db={doc:path=>({set:async value=>records.set(path.split('/')[1],JSON.parse(JSON.stringify(value))),update:async value=>records.set(path.split('/')[1],{...records.get(path.split('/')[1]),...JSON.parse(JSON.stringify(value))})})};
 w.SessionCompanion={canvasStatus:async()=>({connected:true,account:{id:1,name:'Tanner'}}),canvasSnapshot:async()=>{calls++;return {account:{id:1},courses:[{id:10,name:'Information Systems',code:'IS 401',url:'https://byu.instructure.com/courses/10'}],assignments:[{id:20,courseId:10,title:'Build a query',description:'<p>First line<br>Second line</p><script>bad()</script>',dueAt:'2026-11-24T01:30:00Z',points:10,url:'https://byu.instructure.com/courses/10/assignments/20',submission:{submitted:false,missing:true,workflowState:'unsubmitted'}}]}}};
 w.eval(source);return {dom,w,data,records,calls:()=>calls};
}
test('Canvas imports idempotently, preserves local notes and updates deadlines/submissions using local dates',async()=>{
 const {dom,w,data,records,calls}=boot();try{await w.SessionCanvas.status();await w.SessionCanvas.sync();const id='canvas-10-20',first=records.get(id);assert.equal(first.canvas.missing,true);assert.equal(first.status,'todo');assert.equal(first.description,'First line\nSecond line');assert.ok(!first.description.includes('bad()'));const d=new w.Date('2026-11-24T01:30:00Z');assert.equal(first.due,d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'));assert.equal(first.dueTime,String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'));
 records.set(id,{...first,notes:'Keep my notes',skills:['SQL'],goal:'Practice',seconds:123});const base=w.SessionCompanion.canvasSnapshot;w.SessionCompanion.canvasSnapshot=async()=>{const value=await base();value.assignments[0].dueAt='2026-12-01T12:00:00Z';value.assignments[0].submission={submitted:true,missing:false,workflowState:'submitted'};return value};await w.SessionCanvas.sync();assert.equal(records.size,1);assert.equal(records.get(id).notes,'Keep my notes');assert.deepEqual(records.get(id).skills,['SQL']);assert.equal(records.get(id).seconds,123);assert.equal(records.get(id).status,'todo');assert.equal(records.get(id).canvas.submitted,true);assert.equal(records.get(id).canvas.missing,false);assert.ok(data.get('sb.canvasLastSync'));assert.equal(calls(),2);
 }finally{dom.window.close()}
});
test('Canvas imports store an assignment kind from quiz, discussion and exam metadata',async()=>{
 const {dom,w,records}=boot();try{await w.SessionCanvas.status();const base=w.SessionCompanion.canvasSnapshot;w.SessionCompanion.canvasSnapshot=async()=>{const value=await base(),a=value.assignments[0];value.assignments=[
  {...a,id:30,title:'Chapter check',is_quiz_assignment:true},{...a,id:31,title:'Midterm Exam',submission_types:['online_quiz']},{...a,id:32,title:'Week 3 forum',submission_types:['discussion_topic']},
  {...a,id:33,title:'Unit review',submissionTypes:['online_quiz']},{...a,id:34,title:'Final Exam'},{...a,id:35,title:'Pop quiz'},{...a,id:36,title:'Final project',submission_types:['online_upload']},{...a,id:37,title:'Build a query'}];return value};
 await w.SessionCanvas.sync();const kind=id=>records.get('canvas-10-'+id).kind;
 assert.equal(kind(30),'quiz');assert.equal(kind(31),'exam');assert.equal(kind(32),'discussion');assert.equal(kind(33),'quiz');assert.equal(kind(34),'exam');assert.equal(kind(35),'quiz');assert.equal(kind(36),null);assert.equal(kind(37),null)}finally{dom.window.close()}
});
test('duplicate sync is coalesced and late snapshot after sign-out writes nothing',async()=>{
 const {dom,w,records}=boot();try{await w.SessionCanvas.status();let resolve,count=0;w.SessionCompanion.canvasSnapshot=()=>{count++;return new Promise(r=>resolve=r)};const a=w.SessionCanvas.sync(),b=w.SessionCanvas.sync();assert.equal(a,b);await until(()=>count===1);assert.equal(count,1);w.SessionWorkspace.mode='demo';w.dispatchEvent(new w.Event('sessiontv:auth'));resolve({account:{id:1},courses:[{id:1,name:'Class'}],assignments:[{id:2,courseId:1,title:'Late'}]});await a;assert.equal(records.size,0)}finally{dom.window.close()}
});
test('Canvas token is password input, sent only to companion, cleared and never persisted',async()=>{
 const {dom,w,data}=boot();try{w.SessionCompanion.canvasStatus=async()=>({connected:false});w.SessionCanvas.mountSettings(w.document.getElementById('session-canvas'));await until(()=>w.document.querySelector('input[type=password]'));const input=w.document.querySelector('input[type=password]');let token;w.SessionCompanion.connectCanvas=async value=>{token=value;throw Error('sensitive-token-value')};input.value='sensitive-token-value';w.document.querySelector('form').dispatchEvent(new w.Event('submit',{cancelable:true}));await until(()=>!w.document.querySelector('button[type=submit]').disabled);assert.equal(token,'sensitive-token-value');assert.equal(input.value,'');assert.ok(!JSON.stringify([...data]).includes(token));assert.ok(!w.document.body.textContent.includes(token));assert.equal(w.localStorage.length,0)}finally{dom.window.close()}
});
test('failed sync preserves historical tasks and previous success timestamp; demo does not call Canvas',async()=>{
 const {dom,w,data,records}=boot();try{await w.SessionCanvas.status();await w.SessionCanvas.sync();const previous=data.get('sb.canvasLastSync');w.SessionCompanion.canvasSnapshot=async()=>{throw Error('Unavailable')};await w.SessionCanvas.sync();assert.equal(data.get('sb.canvasLastSync'),previous);assert.equal(records.size,1);w.SessionWorkspace.mode='demo';w.dispatchEvent(new w.Event('sessiontv:auth'));let count=0;w.SessionCompanion.canvasStatus=async()=>{count++};await w.SessionCanvas.status();await w.SessionCanvas.sync();w.SessionCanvas.mountSettings(w.document.getElementById('session-canvas'));assert.equal(count,0);assert.equal(w.document.getElementById('session-canvas').textContent,'')}finally{dom.window.close()}
});

test('unchanged Canvas snapshots skip database and course metadata writes',async()=>{
 const {dom,w}=boot();try{await w.SessionCanvas.status();let writes=0,metadata=0;const db=w.db,store=w.store;w.db={doc:path=>({set:async value=>{writes++;return db.doc(path).set(value)},update:async value=>{writes++;return db.doc(path).update(value)}})};w.store=(key,value)=>{if(['sb.classes','sb.canvasCourses','sb.canvasAccount'].includes(key))metadata++;store(key,value)};await w.SessionCanvas.sync();assert.equal(writes,1);assert.equal(metadata,3);await w.SessionCanvas.sync();assert.equal(writes,1);assert.equal(metadata,3)}finally{dom.window.close()}
});
test('disconnect during an imported database write prevents subsequent writes',async()=>{
 const {dom,w,data}=boot();try{await w.SessionCanvas.status();w.SessionCanvas.mountSettings(w.document.getElementById('session-canvas'));await until(()=>[...w.document.querySelectorAll('button')].some(b=>b.textContent==='Disconnect'));const base=w.SessionCompanion.canvasSnapshot;w.SessionCompanion.canvasSnapshot=async()=>{const result=await base();result.assignments.push({...result.assignments[0],id:21});return result};let resolve,writes=0;w.db={doc:()=>({set:()=>{writes++;return new Promise(r=>resolve=r)}})};w.SessionCompanion.disconnectCanvas=async()=>({disconnected:true});const syncing=w.SessionCanvas.sync();await until(()=>writes===1);[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Disconnect').click();await until(()=>w.document.querySelector('input[type=password]'));resolve();await syncing;assert.equal(writes,1);assert.equal(data.get('sb.canvasLastSync'),undefined)}finally{dom.window.close()}
});

test('safe Canvas rate-limit and expired-token errors keep recovery instructions visible',async()=>{
 const {dom,w}=boot();try{await w.SessionCanvas.status();w.SessionCanvas.mountSettings(w.document.getElementById('session-canvas'));w.SessionCompanion.canvasSnapshot=async()=>{throw Error('Canvas is limiting requests. Wait a few minutes before syncing again.')};await w.SessionCanvas.sync();assert.match(w.document.getElementById('session-canvas').textContent,/Wait a few minutes/);w.SessionCompanion.canvasSnapshot=async()=>{throw Error('Your Canvas token expired or was revoked. Create a new token and reconnect.')};await w.SessionCanvas.sync();assert.match(w.document.getElementById('session-canvas').textContent,/Create a new token and reconnect/)}finally{dom.window.close()}
});

test('existing assignment imports use an atomic patch preserving concurrently edited local fields',async()=>{
 const {dom,w,records}=boot();try{await w.SessionCanvas.status();await w.SessionCanvas.sync();const id='canvas-10-20',base=w.SessionCompanion.canvasSnapshot;w.SessionCompanion.canvasSnapshot=async()=>{const result=await base();result.assignments[0].title='Changed by Canvas';return result};let updates=0;w.db={doc:path=>({set:()=>{throw Error('Existing assignments must use update')},update:async patch=>{updates++;records.set(id,{...records.get(id),notes:'Edited during sync',skills:['Python']});records.set(id,{...records.get(id),...JSON.parse(JSON.stringify(patch))})}})};await w.SessionCanvas.sync();assert.equal(updates,1);assert.equal(records.get(id).title,'Changed by Canvas');assert.equal(records.get(id).notes,'Edited during sync');assert.deepEqual(records.get(id).skills,['Python'])}finally{dom.window.close()}
});

test('Canvas keeps renamed class aliases and custom code/name while skipping locally excluded courses',async()=>{
 const {dom,w,data,records}=boot();try{await w.SessionCanvas.status();await w.SessionCanvas.sync();const original=data.get('sb.canvasCourses')['10'];await w.SessionCanvas.mutateClasses(async()=>{const classes=data.get('sb.classes');classes['My custom class']={...classes[original],code:'CUSTOM',name:'My preferred name'};delete classes[original];data.set('sb.classes',classes);data.set('sb.canvasCourses',{'10':'My custom class'});records.set('canvas-10-20',{...records.get('canvas-10-20'),course:'My custom class'})});await w.SessionCanvas.sync();assert.equal(data.get('sb.canvasClasses'),undefined);assert.equal(data.get('sb.canvasCourses')['10'],'My custom class');assert.equal(data.get('sb.classes')['My custom class'].code,'CUSTOM');assert.equal(data.get('sb.classes')['My custom class'].name,'My preferred name');assert.equal(records.get('canvas-10-20').course,'My custom class');
 await w.SessionCanvas.mutateClasses(async()=>{data.set('sb.canvasExcludedCourses',['10']);data.set('sb.classes',{});data.set('sb.canvasCourses',{});records.clear()});await w.SessionCanvas.sync();assert.equal(records.size,0);assert.deepEqual(Object.keys(data.get('sb.classes')),[]);assert.deepEqual(Object.keys(data.get('sb.canvasCourses')),[]);
 }finally{dom.window.close()}
});
test('class mutations cancel snapshots promptly, serialize changes and reject late stale imports',async()=>{
 const {dom,w,records}=boot();try{await w.SessionCanvas.status();const snapshot=w.SessionCompanion.canvasSnapshot;let releaseSnapshot;w.SessionCompanion.canvasSnapshot=()=>new Promise(r=>releaseSnapshot=async()=>r(await snapshot()));const syncing=w.SessionCanvas.sync();await until(()=>releaseSnapshot);const order=[];let releaseMutation;const first=w.SessionCanvas.mutateClasses(async()=>{order.push('first');records.set('local',{notes:'Local mutation'});await new Promise(r=>releaseMutation=r)});const second=w.SessionCanvas.mutateClasses(async()=>{order.push('second')});await until(()=>order.length===1);await syncing;assert.equal(records.has('canvas-10-20'),false);let newSync=0;w.SessionCompanion.canvasSnapshot=async()=>{newSync++;return snapshot()};await w.SessionCanvas.sync();assert.equal(newSync,0);assert.deepEqual(order,['first']);releaseMutation();await first;await second;assert.deepEqual(order,['first','second']);await releaseSnapshot();await new Promise(r=>setTimeout(r,10));assert.equal(records.has('canvas-10-20'),false);await w.SessionCanvas.sync();assert.equal(newSync,1);assert.equal(records.get('local').notes,'Local mutation');
 }finally{dom.window.close()}
});

test('automatic Canvas sync is once per local day across reloads, with manual sync always available',async()=>{
 const {dom,w,data,calls}=boot();try{data.set('sb.canvasSync',true);w.dispatchEvent(new w.Event('sessiontv:auth'));await until(()=>calls()===1);const day=data.get('sb.canvasAutoSyncDay');assert.ok(day);for(const event of ['online','focus','sessiontv:auth'])w.dispatchEvent(new w.Event(event));await new Promise(r=>setTimeout(r,300));assert.equal(calls(),1);await w.SessionCanvas.sync();assert.equal(calls(),2);assert.equal(data.get('sb.canvasAutoSyncDay'),day);data.set('sb.canvasAutoSyncDay','2000-1-1');w.dispatchEvent(new w.Event('online'));await until(()=>calls()===3);assert.equal(data.get('sb.canvasAutoSyncDay'),day);
 }finally{dom.window.close()}
});

test('the owner can sync in the cloud without a paired companion',async()=>{
 const {dom,w}=boot();
 try{
  w.SessionTVConfig={ownerId:w.SessionCloud.user.id='sample-owner'};
  let requests=0,reloads=0,companionSnapshots=0;
  w.SessionCloud.requestCanvasSync=async()=>{requests++;return 'success'};
  w.SessionCloud.reloadCanvasWorkspace=async()=>{reloads++};
  w.SessionCompanion.canvasStatus=async()=>({connected:false});
  w.SessionCompanion.canvasSnapshot=async()=>{companionSnapshots++};
  const panel=w.document.getElementById('session-canvas');
  w.SessionCanvas.mountSettings(panel);
  await until(()=>[...panel.querySelectorAll('button')].some(button=>button.textContent==='Sync now'));
  const sync=[...panel.querySelectorAll('button')].find(button=>button.textContent==='Sync now');
  assert(sync.hasAttribute('data-write'));
  sync.click();
  await until(()=>panel.textContent.includes('Canvas is up to date.'));
  assert.equal(requests,1);
  assert.equal(reloads,1);
  assert.equal(companionSnapshots,0);
 }finally{dom.window.close()}
});
