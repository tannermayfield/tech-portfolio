import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
const source=readFileSync(new URL('../public/js/composer.js',import.meta.url),'utf8');
const wait=()=>new Promise(r=>setTimeout(r,15));
function boot(section='project',mode='work',user='owner',saved=[]){
 const dom=new JSDOM('<form id="coach-form"><textarea id="coach-input"></textarea><div class="project-model-controls"><button type="button" id="model">Medium</button></div><div class="speech-controls"><button type="button" data-speech="mic">Mic</button></div><button type="submit" id="coach-send">Send</button><button id="project-stop" type="button" hidden>Stop</button></form>',{runScripts:'dangerously',url:'https://session.test'}),w=dom.window;
 for(const [key,value] of saved)w.sessionStorage.setItem(key,value);
 w.SessionCloud={user:{id:user}};w.SessionWorkspace={mode:'private'};w.current={mood:section,active:'task'};w.T=()=>({id:'task'});w.projMode=()=>mode;w.toast=value=>w.lastToast=value;w.SessionStudyChats={state:{effort:'medium',ready:true,busy:false},setEffort(value){this.state.effort=value},stop(){this.stopped=true}};w.eval(source);return {dom,w};
}
test('project draft text survives a reload in the same tab and stays scoped to its mode and account',()=>{
 const original=boot();
 const type=(w,text)=>{const input=w.document.getElementById('coach-input');input.value=text;input.dispatchEvent(new w.Event('input'))};
 const value=w=>w.document.getElementById('coach-input').value;
 let saved;
 try{type(original.w,'Unsent work');saved=Object.entries(original.w.sessionStorage)}finally{original.dom.window.close()}
 const restored=boot('project','work','owner',saved),plan=boot('project','plan','owner',saved),other=boot('project','work','other',saved);
 try{
  assert.equal(value(restored.w),'Unsent work');assert.equal(value(plan.w),'');assert.equal(value(other.w),'');
  type(restored.w,'');assert.equal(restored.w.sessionStorage.length,0);
 }finally{for(const instance of [restored,plan,other])instance.dom.window.close()}
});
test('Work composer preserves existing textarea, model and speech listeners through stable rerenders',async()=>{
 const {dom,w}=boot();try{const input=w.document.getElementById('coach-input'),model=w.document.getElementById('model');let clicks=0;model.onclick=()=>clicks++;input.value='Draft';await wait();assert.ok(w.document.getElementById('coach-form').classList.contains('composer-work'));assert.equal(input.parentElement.className,'composer-input-row');assert.equal(model.closest('.composer-right')!==null,true);model.click();assert.equal(clicks,1);w.document.body.append(w.document.createElement('span'));await wait();assert.equal(input.value,'Draft');assert.equal(w.document.querySelectorAll('.composer-bottom').length,1);assert.equal(w.document.querySelector('.composer-access').hidden,false);w.document.querySelector('.composer-access').click();assert.match(w.document.querySelector('.composer-access-popup').textContent,/Approve for me/)}finally{dom.window.close()}
});
test('study composer fixes Medium thinking and keeps future voice separate from dictation',async()=>{
 const {dom,w}=boot('class');try{await wait();const select=w.document.querySelector('.composer-study-effort');assert.equal(select.value,'medium');assert.equal(select.disabled,true);assert.equal(select.options.length,1);assert.equal(w.document.querySelector('.composer-access').hidden,true);let mic=0;w.document.querySelector('[data-speech=mic]').onclick=()=>mic++;assert.equal(w.document.getElementById('coach-send').disabled,true);assert.equal(w.document.getElementById('coach-send').getAttribute('aria-label'),'Voice mode coming soon');w.document.getElementById('coach-send').click();assert.equal(mic,0);w.document.querySelector('[data-speech=mic]').click();assert.equal(mic,1);const input=w.document.getElementById('coach-input');input.value='Hello';input.dispatchEvent(new w.Event('input'));await wait();assert.equal(w.document.getElementById('coach-send').disabled,false);assert.equal(w.document.getElementById('coach-send').getAttribute('aria-label'),'Send message');w.SessionStudyChats.state.busy=true;w.document.body.append(w.document.createElement('span'));await wait();w.document.getElementById('coach-send').click();assert.equal(w.SessionStudyChats.stopped,true)}finally{dom.window.close()}
});
test('attachments are real text files with limits, removable chips, and explicit consumption',async()=>{
 const {dom,w}=boot();try{await w.SessionComposer.attach([new w.File(['<b>text only</b>'],'notes.html',{type:'text/html'})]);assert.equal(w.SessionComposer.peekAttachments()[0].text,'<b>text only</b>');assert.equal(w.document.querySelector('.composer-file b'),null);assert.equal(w.document.querySelector('.composer-file span').textContent,'notes.html');await w.SessionComposer.attach([new w.File(['x'],'image.svg')]);assert.match(w.lastToast,/text or code/);await w.SessionComposer.attach([new w.File(['x'.repeat(10001)],'large.txt')]);assert.match(w.lastToast,/10 KB/);assert.equal(w.SessionComposer.peekAttachments().length,1);const consumed=w.SessionComposer.consumeAttachments();assert.equal(consumed[0].name,'notes.html');assert.equal(w.SessionComposer.peekAttachments().length,0);await w.SessionComposer.attach([new w.File(['hello'],'small.txt')]);w.document.querySelector('.composer-file button').click();assert.equal(w.SessionComposer.peekAttachments().length,0)}finally{dom.window.close()}
});
test('demo does not allow attachment loading',async()=>{
 const {dom,w}=boot();try{w.SessionWorkspace.mode='demo';w.dispatchEvent(new w.Event('sessiontv:auth'));await wait();await w.SessionComposer.attach([new w.File(['secret'],'note.txt')]);assert.equal(w.SessionComposer.peekAttachments().length,0);assert.equal(w.document.querySelector('.composer-plus').hidden,true)}finally{dom.window.close()}
});

test('Work approval picker remembers automatic review and omits Full access',()=>{
 const {dom,w}=boot();try{const preferences=new Map();w.recall=(key,fallback)=>preferences.get(key)??fallback;w.store=(key,value)=>preferences.set(key,value);const trigger=w.document.querySelector('.composer-access');trigger.click();assert.equal(w.document.querySelector('[aria-label="Full access"]'),null);w.document.querySelector('[aria-label="Approve for me"]').click();assert.equal(w.SessionComposer.approvalMode(),'auto_review');assert.equal(trigger.textContent,'Approve for me');trigger.click();assert.equal(w.document.querySelector('.composer-approval-picker [aria-pressed=true]').getAttribute('aria-label'),'Approve for me');}finally{dom.window.close()}
});
