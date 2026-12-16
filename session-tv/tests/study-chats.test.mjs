import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const source=readFileSync(new URL('../public/js/study-chats.js',import.meta.url),'utf8'),hooks=readFileSync(new URL('../public/js/core/hooks.js',import.meta.url),'utf8');
const wait=async check=>{for(let i=0;i<100;i++){if(check())return;await new Promise(resolve=>setTimeout(resolve,5));}throw new Error('Study UI did not settle');};
const actionSource=readFileSync(new URL('../public/js/chat-actions.js',import.meta.url),'utf8');
function boot({mode='private',active='class-a',projectMode='apply',connected=true,values={},start,account='account-a',models=[{slug:'newest-model',display_name:'Newest model'}]}={}){
 const dom=new JSDOM('<div id="chat-actions"></div><section id="coach-wrap"><div id="coach-quick"></div><div id="coach-log"></div><form id="coach-form"><textarea id="coach-input"></textarea><button id="coach-send">Send</button></form></section><button id="pref-tab-ai">AI</button>',{runScripts:'dangerously',url:'https://tannermayfield.dev/session-tv/'}),w=dom.window,data=new Map(Object.entries(values)),calls=[],toasts=[],formatted=[],legacy=[];
 w.TextEncoder=TextEncoder;w.SessionWorkspace={mode,readOnly:mode==='demo'};w.SessionCloud={user:mode==='private'?{id:'supabase-owner'}:null};
 w.recall=(key,fallback)=>data.get(key)??fallback;w.store=(key,value)=>data.set(key,JSON.parse(JSON.stringify(value)));w.$=id=>w.document.getElementById(id);w.toast=message=>toasts.push(message);
 w.tasks=[{id:'class-a',track:'class',title:'Design a schema',course:'IS 350',description:'Create tables for a library.',due:'2026-12-01',dueTime:'17:00',skills:['skill-a']},{id:'class-b',track:'class',title:'Other assignment',course:'IS 350'},{id:'skill-a',track:'skill',title:'SQL joins',level:2,goal:'Explain join behavior'},{id:'project-a',track:'project',title:'Project code',course:'Folder project'}];
 w.projMode=()=>projectMode;w.pslug=name=>name.toLowerCase().replaceAll(' ','-');w.projData=()=>({goal:'Demonstrate a reliable flight data pipeline'});
 w.current={active,wrapUp:{}};w.T=id=>w.tasks.find(task=>task.id===id);w.typeOf=task=>task.track;w.skillLevel=task=>task.level||1;w.chatKey=task=>task.id;w.coachTurns={};
 w.eval(hooks);const run=(name,core)=>(...args)=>w.SessionTV.hooks.run(name,args,core);
 w.renderCoachLog=run('coach:render',()=>legacy.push('log'));w.renderWork=run('work:render',()=>{legacy.push('work');w.renderCoachLog();});w.sendCoach=run('coach:send',async(text,show)=>{legacy.push({text,show});return {legacy:true};});w.sample=()=>{throw Error('Legacy API must never run for study chats');};
 w.fmtMsg=(text,ai)=>{formatted.push({text,ai});const div=w.document.createElement('div');div.textContent=text;return div.innerHTML.replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>');};
 w.SessionCompanion={chatGPTStatus:async()=>{calls.push({type:'status'});return {connected,planUsageEnabled:connected,account:{client_id:account,email:'learner@example.com'}};},chatGPTModels:async()=>{calls.push({type:'models'});return {models};},chatGPTStart:async options=>{calls.push({type:'start',options});if(start)return start(options);options.onEvent({type:'response.output_text.delta',delta:'**Concept** explained'});options.onEvent({type:'response.completed'});}};
 w.eval(source);return {dom,w,data,calls,toasts,formatted,legacy};
}
test('class study chat uses private ChatGPT live model, fixed Medium, assignment context, and Markdown replies',async()=>{
 const app=boot();try{await app.w.SessionStudyChats.refresh();assert.equal(app.w.SessionStudyChats.state.ready,true);assert.equal(app.w.SessionStudyChats.setEffort('low'),false);
 const result=await app.w.sendCoach('Help me understand <img src=x onerror=alert(1)>');assert.equal(result.completed,true);assert.equal(result.sent,true);assert.equal(result.text,'**Concept** explained');const request=app.calls.find(call=>call.type==='start').options;assert.equal(request.model,'newest-model');assert.equal(request.effort,'medium');assert(request.messages[0].content.includes('Design a schema'));assert(request.messages[0].content.includes('IS 350'));assert(request.messages[0].content.includes('2026-12-01'));assert(request.messages[0].content.includes('SQL joins'));assert(!('workspace'in request));
 const record=app.data.get('sb.studyChats')['class:is 350'];assert.equal(record.messages.length,2);assert.equal(record.messages[1].content,'**Concept** explained');assert.equal(app.w.document.querySelector('#coach-log img'),null);assert(app.w.document.querySelector('#coach-log strong'));assert(app.formatted.every(value=>value.ai===true));assert.equal(app.w.coachTurns['class-a'].length,2);
 }finally{app.dom.window.close();}
});
test('assignments share their class conversation and skills retain independent conversations and newest model overrides a saved older choice',async()=>{
 const values={'sb.studyChatAccount':'account-a','sb.chatgptAccount':'account-a','sb.studyChats':{'class-a':{account:'account-a',model:'older-model',effort:'low',messages:[{role:'user',content:'Old question'},{role:'assistant',content:'Earlier response'}]}}};
 const app=boot({values,models:[{slug:'newest-model'},{slug:'older-model'}]});try{await app.w.SessionStudyChats.refresh();assert.equal(app.w.SessionStudyChats.state.model,'newest-model');assert.equal(app.w.SessionStudyChats.state.effort,'medium');await app.w.sendCoach('Follow up');
 app.w.current.active='class-b';app.w.renderWork();await app.w.sendCoach('Second assignment');app.w.current.active='skill-a';app.w.current.wrapUp['skill-a']=true;app.w.renderWork();await app.w.sendCoach('Teach back time');const request=app.calls.filter(call=>call.type==='start').at(-1).options;assert.match(request.messages[0].content,/SQL joins/);assert.match(request.messages[0].content,/Explain join behavior/);assert.match(request.messages[0].content,/teach this skill back/);assert(!request.messages.some(message=>message.content==='Follow up'));const histories=app.data.get('sb.studyChats');assert.equal(Object.keys(histories).length,3);assert.equal(histories['class-a'].messages.length,2);assert.equal(histories['class:is 350'].messages.length,6);assert.equal(histories['skill-a'].messages.length,2);
 }finally{app.dom.window.close();}
});
test('not-connected state offers the actual AI preference tab without using legacy inference',async()=>{
 const app=boot({connected:false});try{await app.w.SessionStudyChats.refresh();let view;app.w.SessionPreferences={open:value=>view=value};app.w.document.querySelector('.study-chat-status button').click();assert.equal(view,'ai');assert.equal((await app.w.sendCoach('Question')).sent,false);assert(!app.calls.some(call=>call.type==='start'));assert.equal(app.w.document.getElementById('coach-send').disabled,true);
 }finally{app.dom.window.close();}
});
test('public demo cannot fetch model catalogs, start AI, or show private histories',async()=>{
 const app=boot({mode:'demo',values:{'sb.studyChats':{'class-a':{account:'account-a',messages:[{role:'assistant',content:'Private material'}]}}}});try{assert.equal((await app.w.sendCoach('Question')).sent,false);await app.w.SessionStudyChats.refresh();assert.equal(app.calls.length,0);assert(!app.w.document.getElementById('coach-log').textContent.includes('Private material'));assert.equal(app.w.document.getElementById('coach-form').hidden,true);
 }finally{app.dom.window.close();}
});
test('a completed study prompt proposes a backlog write and only an explicit approval saves it',async()=>{
 const writes=[];
 const app=boot({start:async({onEvent})=>{
  onEvent({type:'response.output_text.delta',delta:'Review this task.\n```sessiontv-action\n{"action":"add_backlog_task","project":"Folder project","title":"Test the join","list":"work"}\n```'});
  onEvent({type:'response.completed'});
 }});
 const {w}=app;
 try{
  w.SessionProjectChats={names:()=>['Folder project']};
  w.SessionProjectBacklogs={add:async(...args)=>{writes.push(args);return true}};
  w.db={doc:()=>({get:async()=>({exists:false})})};
  w.eval(actionSource);
  const result=await w.sendCoach('Add a Work task to Folder project to test the join.');
  assert.equal(result.completed,true);
  assert.equal(writes.length,0);
  assert.match(app.calls.find(call=>call.type==='start').options.messages[0].content,/add_backlog_task/);
  const approval=w.document.querySelector('.chat-proposal button');
  assert.equal(approval.textContent,'Apply change');
  approval.click();
  await wait(()=>writes.length===1&&w.document.querySelector('.chat-proposal button')?.textContent==='Applied');
  assert.deepEqual(writes[0].slice(0,3),['Folder project','Test the join','ai']);
  assert.equal(app.data.get('sb.studyChats')['class:is 350'].messages[1].actions[0].applied,true);
 }finally{app.dom.window.close();}
});
test('a study reply cannot overwrite an editor draft changed during generation',async()=>{
 const app=boot({active:'skill-a',start:async({onEvent})=>{
  draft='SELECT 2';
  onEvent({type:'response.output_text.delta',delta:'```sessiontv-action\n{"action":"replace_editor","code":"SELECT 3"}\n```'});
  onEvent({type:'response.completed'});
 }});
 let draft='SELECT 1';
 const {w}=app;
 try{
  w.WS={id:'skill-a',kind:'sql',ed:{get:()=>draft,set:value=>draft=value}};
  w.eval(actionSource);
  await w.sendCoach('Replace the SQL in my editor with SELECT 3.');
  const approval=w.document.querySelector('.chat-proposal button');
  assert.ok(approval);
  approval.click();
  assert.equal(draft,'SELECT 2');
  assert.match(w.document.querySelector('.chat-proposal').textContent,/editor changed/);
 }finally{app.dom.window.close();}
});
test('project send/render paths delegate unchanged and never fetch ChatGPT study models',async()=>{
 const app=boot({active:'project-a'});try{assert.deepEqual(await app.w.sendCoach('Build this','Build'),{legacy:true});app.w.renderCoachLog();app.w.renderWork();assert.equal(app.calls.length,0);assert(app.legacy.some(value=>value.text==='Build this'));assert(app.legacy.includes('work'));assert(app.legacy.includes('log'));
 }finally{app.dom.window.close();}
});
test('Client uses the project goal and stores a separate history',async()=>{
 const {dom,w,calls,data}=boot({active:'project-a',projectMode:'client'});
 try{
  await w.sendCoach('What should the pipeline deliver?');
  const prompt=calls.find(call=>call.type==='start').options.messages[0].content;
  assert.match(prompt,/Role-play the client/);
  assert.match(prompt,/Demonstrate a reliable flight data pipeline/);
  assert.ok(data.get('sb.studyChats')['client:folder-project']);
  assert.match(w.$('coach-log').textContent,/Client/);
 }finally{dom.window.close();}
});
test('Code review practice uses the selected tool and asks for a justified verdict',async()=>{
 const {dom,w,calls}=boot({active:'skill-a'});
 try{
  w.tasks.find(task=>task.id==='skill-a').tools=['CTEs','LEFT JOIN'];
  await w.SessionStudyChats.refresh();
  w.renderWork();
  const actions=w.$('chat-actions');
  actions.querySelector('select').value='LEFT JOIN';
  actions.querySelector('button').click();
  await wait(()=>calls.some(call=>call.type==='start'));
  const prompt=calls.find(call=>call.type==='start').options.messages.at(-1).content;
  assert.match(prompt,/LEFT JOIN/);
  assert.match(prompt,/Do not reveal the verdict/);
  assert.match(prompt,/test or counterexample/);
 }finally{dom.window.close();}
});
test('failed and incomplete streams preserve user messages and partial replies with visible recovery',async()=>{
 for(const type of ['error','response.failed','response.incomplete','unfinished']){
  const app=boot({start:async({onEvent})=>{onEvent({type:'response.output_text.delta',delta:'Partial answer'});if(type!=='unfinished')onEvent({type,message:'Usage unavailable'});}});try{await app.w.SessionStudyChats.refresh();const result=await app.w.sendCoach('Question');assert.equal(result.completed,false);const history=app.data.get('sb.studyChats')['class:is 350'];assert.equal(history.messages[0].content,'Question');assert.equal(history.messages[1].content,'Partial answer');assert.match(app.w.document.getElementById('coach-log').textContent,type==='unfinished'?/before completion/:/Usage unavailable/);assert.equal(app.w.SessionStudyChats.state.busy,false);
  }finally{app.dom.window.close();}
 }
});
test('Stop aborts inference and keeps the streamed portion',async()=>{
 let started;const app=boot({start:({onEvent,signal})=>new Promise((resolve,reject)=>{onEvent({type:'response.output_text.delta',delta:'First half'});started=()=>{assert.equal(signal.aborted,true);reject(new app.w.DOMException('Stopped','AbortError'));};signal.addEventListener('abort',()=>started());})});try{await app.w.SessionStudyChats.refresh();const sending=app.w.sendCoach('Question');await wait(()=>started);assert.match(app.w.document.getElementById('coach-log').textContent,/First half/);app.w.SessionStudyChats.stop();const result=await sending;assert.equal(result.completed,false);assert.equal(app.data.get('sb.studyChats')['class:is 350'].messages[1].content,'First half');assert.match(app.w.document.getElementById('coach-log').textContent,/Stopped/);
 }finally{app.dom.window.close();}
});
test('sign-out invalidates delayed callbacks and prevents stale history or DOM updates',async()=>{
 let resume,observed;const app=boot({start:options=>{observed=options;return new Promise(resolve=>resume=()=>{options.onEvent({type:'response.output_text.delta',delta:'Secret after logout'});options.onEvent({type:'response.completed'});resolve();});}});try{await app.w.SessionStudyChats.refresh();const sending=app.w.sendCoach('Original');await wait(()=>resume);const before=JSON.stringify(app.data.get('sb.studyChats'));app.w.SessionWorkspace.mode='demo';app.w.SessionWorkspace.readOnly=true;app.w.SessionCloud.user=null;app.w.dispatchEvent(new app.w.Event('sessiontv:auth'));resume();await sending;assert.equal(observed.signal.aborted,true);assert.equal(JSON.stringify(app.data.get('sb.studyChats')),before);assert(!app.w.document.getElementById('coach-log').textContent.includes('Secret after logout'));
 }finally{app.dom.window.close();}
});
test('account changes clear earlier account study history before a new request',async()=>{
 const app=boot();try{await app.w.SessionStudyChats.refresh();await app.w.sendCoach('Old account question');app.data.set('sb.chatgptChats',[{role:'user',content:'Old general conversation'}]);app.w.SessionCompanion.chatGPTStatus=async()=>({connected:true,account:{client_id:'account-b'}});await app.w.SessionStudyChats.refresh();assert.deepEqual(app.data.get('sb.studyChats'),{});assert.deepEqual(app.data.get('sb.chatgptChats'),[]);await app.w.sendCoach('New account question');const request=app.calls.filter(call=>call.type==='start').at(-1).options;assert(!request.messages.some(message=>message.content==='Old account question'));assert.equal(app.data.get('sb.studyChats')['class:is 350'].account,'account-b');
 }finally{app.dom.window.close();}
});
test('large context and full histories produce bounded paired requests under the companion body limit',async()=>{
 const messages=Array.from({length:60},(_,index)=>({role:index%2?'assistant':'user',content:'界'.repeat(1000)}));const values={'sb.studyChatAccount':'account-a','sb.chatgptAccount':'account-a','sb.studyChats':{'class-a':{account:'account-a',messages}}};const app=boot({values});try{app.w.tasks[0].description='界'.repeat(100000);await app.w.SessionStudyChats.refresh();await app.w.sendCoach('Explain this');const request=app.calls.find(call=>call.type==='start').options;const body={model:request.model,effort:request.effort,messages:request.messages};assert(new TextEncoder().encode(JSON.stringify(body)).length<=30000);assert(request.messages.length<62);assert.equal(request.messages[1].role,'user');assert.equal(app.data.get('sb.studyChats')['class:is 350'].messages.length,62);
 }finally{app.dom.window.close();}
});

test('initial boot and an auth refresh initialize the study provider once without render loops',async()=>{
 const app=boot();try{await wait(()=>app.w.SessionStudyChats.state.ready);assert.equal(app.calls.filter(call=>call.type==='status').length,1);assert.equal(app.calls.filter(call=>call.type==='models').length,1);
 app.w.dispatchEvent(new app.w.Event('sessiontv:auth'));assert.equal(app.w.document.getElementById('coach-form').hidden,true);app.w.renderWork();await wait(()=>app.w.SessionStudyChats.state.ready);assert.equal(app.w.document.getElementById('coach-form').hidden,false);assert.equal(app.calls.filter(call=>call.type==='status').length,2);assert.equal(app.calls.filter(call=>call.type==='models').length,2);
 }finally{app.dom.window.close();}
 const disconnected=boot({connected:false});try{await wait(()=>disconnected.w.document.querySelector('.study-chat-status button'));await new Promise(resolve=>setTimeout(resolve,25));assert.equal(disconnected.calls.filter(call=>call.type==='status').length,1);assert.equal(disconnected.calls.filter(call=>call.type==='models').length,0);}finally{disconnected.dom.window.close();}
});

test('catalog usage limit offers retry without reporting a disconnected account',async()=>{const app=boot();try{await app.w.SessionStudyChats.refresh();const models=app.w.SessionCompanion.chatGPTModels;app.w.SessionCompanion.chatGPTModels=async()=>{throw Error('ChatGPT usage limit reached. Your account remains connected.')};await app.w.SessionStudyChats.refresh();assert.equal(app.w.SessionStudyChats.state.connected,true);assert.equal(app.w.document.querySelector('.study-chat-status button').textContent,'Retry');app.w.SessionCompanion.chatGPTModels=models;await app.w.SessionStudyChats.refresh();assert.equal(app.w.SessionStudyChats.state.ready,true);}finally{app.dom.window.close()}});

test('skill study chats describe the learner from the coach profile, the stage by name and the chosen editor',async()=>{
 const app=boot({active:'skill-a'});try{
  const w=app.w,profile={name:'Sam',pronouns:'they/them',school:'Information Systems',goal:'a data analyst internship',focus:'SQL',buildProjects:[]};
  w.coachProfile=()=>profile;w.coachLearner=p=>p.name+', an '+p.school+' student preparing for '+p.goal;w.LVL_NAMES=['','New','Learned','Experienced','Mastered'];
  w.eval("var COACH_RULES={skill:'Match their stage.',class:'Graded coursework.'}");
  const flags=[];w.wsRulesFor=(task,options)=>{flags.push(options?.flags);return '\n\nThey have a SQL editor open beside this chat.'};
  await w.SessionStudyChats.refresh();await w.sendCoach('Quiz me');
  const content=app.calls.find(call=>call.type==='start').options.messages[0].content;
  assert.match(content,/The learner is Sam, an Information Systems student preparing for a data analyst internship \(focus: SQL\)\. Use they\/them pronouns/);
  assert.match(content,/Match their stage\./);assert.match(content,/They have a SQL editor open beside this chat\./);assert.deepEqual(flags,[false]);
  assert.match(content,/"level":"Learned"/);
 }finally{app.dom.window.close();}
});

test('Chat and Work change the coaching instruction within the same class history',async()=>{
 const app=boot();
 try{
  await app.w.SessionStudyChats.refresh();
  const work=[...app.w.document.querySelectorAll('.study-modes button')].find(button=>button.textContent==='Work');
  work.click();
  await app.w.sendCoach('Guide me through the exercise');
  assert.equal(app.data.get('sb.studyChatModes')['class:is 350'],'work');
  assert.match(app.calls.filter(call=>call.type==='start').at(-1).options.messages[0].content,/Work mode/);
  const chat=[...app.w.document.querySelectorAll('.study-modes button')].find(button=>button.textContent==='Chat');
  chat.click();await app.w.sendCoach('Can you explain that?');
  assert.equal(app.data.get('sb.studyChats')['class:is 350'].messages.length,4);
  assert.match(app.calls.filter(call=>call.type==='start').at(-1).options.messages[0].content,/Chat mode/);
 }finally{app.dom.window.close();}
});
