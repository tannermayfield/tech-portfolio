/* Work task selection, verification, and the foreground Codex queue. */
(()=>{
 const efforts=['low','medium','high','xhigh'];
 const selections=new Map(),workInFlight=new Map(),pendingWrites=new Set();
 let queue=null,editing=null,selectedSkills=new Set(),category='All';
 const writable=()=>SessionWorkspace.mode!=='demo'&&!SessionWorkspace.readOnly;
 const active=(name)=>{const task=T(current?.active);return writable()&&TV.mode==='task'&&task&&task.course===name&&projMode(task)==='work'};
 const update=(id,patch)=>db.doc('tasks/'+id).update(patch);
 const moveToVerify=id=>guard(()=>update(id,{codexReview:true}));
 const render=()=>{const task=T(current?.active);if(task&&typeOf(task)==='project')ppRender(task)};
 const button=(text,label,handler,write=true)=>{const b=document.createElement('button');b.type='button';b.className='pp-pill';b.textContent=text;b.setAttribute('aria-label',label);b.onclick=handler;b.disabled=!writable();if(write)b.dataset.write='';return b};
 const skills=document.createElement('dialog');skills.id='task-skill-picker';skills.className='confirm-dlg';skills.innerHTML='<div class="local-panel"><h2>Task skills</h2><div class="gd-filt" data-categories></div><div class="task-skill-list"></div><div class="row"><button type="button" class="btn ghost" data-cancel>Cancel</button><button type="button" class="btn" data-save data-write>Save skills</button></div><p role="status"></p></div>';document.body.append(skills);
 skills.querySelector('[data-cancel]').onclick=()=>skills.close();
 function renderSkills(){const all=tasks.filter(task=>typeOf(task)==='skill'&&task.status!=='archived'),filters=skills.querySelector('[data-categories]'),list=skills.querySelector('.task-skill-list');filters.replaceChildren();list.replaceChildren();for(const cat of ['All',...subsOf('skill')]){const b=button(cat,cat,()=>{category=cat;renderSkills()},false);b.setAttribute('aria-pressed',String(category===cat));filters.append(b)}for(const cat of subsOf('skill')){if(category!=='All'&&category!==cat)continue;const section=document.createElement('section'),title=document.createElement('h3');title.textContent=cat;section.append(title);for(const task of all.filter(task=>catOf(task)===cat)){const b=button(task.title,'Select '+task.title,()=>{selectedSkills.has(task.id)?selectedSkills.delete(task.id):selectedSkills.add(task.id);renderSkills()});b.setAttribute('aria-pressed',String(selectedSkills.has(task.id)));section.append(b)}list.append(section)}if(!all.length)list.textContent='Add skills in Settings → My Database → Skills first.';}
 skills.querySelector('[data-save]').onclick=async()=>{if(!writable()||!editing)return;try{await update(editing,{skills:[...selectedSkills]});skills.close();render()}catch{skills.querySelector('[role=status]').textContent='Could not save. Try again.'}};
 const selection=name=>{if(!selections.has(name))selections.set(name,new Set());return selections.get(name)};
 const workRows=name=>SessionProjectBacklogs.items(name).filter(({task,who})=>who==='ai'&&task.status!=='done');
 const prepared=task=>!task.codexReview&&efforts.includes(task.codexEffort)&&String(task.codexPrompt||'').trim();
 function begin(name,taskId){
  const selected=selection(name);
  const linked=workRows(name).map(row=>row.task).filter(task=>!task.codexReview&&!pendingWrites.has(task.id)&&(taskId?task.id===taskId:selected.has(task.id)));
  if(!linked.length)return [];
  for(const task of linked){workInFlight.set(task.id,task);selected.delete(task.id)}
  return linked;
 }
 async function finish(name,linked,completed){
  await Promise.all(linked.map(async task=>{
   if(workInFlight.get(task.id)!==task)return;
   const pending=workRows(name).some(row=>row.task.id===task.id);
   const saved=completed&&pending&&await moveToVerify(task.id);
   if(workInFlight.get(task.id)!==task)return;
   workInFlight.delete(task.id);
   if(!saved&&pending)selection(name).add(task.id);
  }));
 }
 function pause(){if(!queue||queue.paused)return;queue.paused=true;if(queue.inFlight)SessionCompanion.cancel();render()}
 async function run(name){if(queue){pause();return}if(!active(name)||SessionProjectChats.busy)return;if($('coach-input').value.trim()){toast('Send or clear your draft before auto run.');return}if(!workRows(name).some(({task})=>prepared(task))){toast('There are no tasks with saved prompts to run.');return}
  const state=queue={name,paused:false,inFlight:false};const attempted=new Set();render();
  try{while(queue===state&&!state.paused&&active(name)){
   if($('coach-input').value.trim()){toast('Auto run paused to preserve your draft.');break}
   const row=workRows(name).find(({task})=>!attempted.has(task.id)&&prepared(task));if(!row)break;const task=row.task;attempted.add(task.id);state.inFlight=true;
   const result=await SessionProjectChats.sendTask(name,task.codexPrompt,task.codexEffort,task.id);state.inFlight=false;
   if(state.paused||!active(name)||!result?.completed){if(!state.paused)toast('Auto run paused. Review the current task and Codex response before retrying.');break}
  }}catch(error){toast('Auto run paused: '+error.message)}finally{if(queue===state)queue=null;render()}
 }
 async function changeTask(task,save){
  if(!writable()||pendingWrites.has(task.id)||workInFlight.has(task.id))return;
  pendingWrites.add(task.id);render();
  try{if(await save())selection(task.course||'Project').delete(task.id)}
  finally{pendingWrites.delete(task.id);render()}
 }
 function taskOptions(name,task){
  const menu=document.createElement('details');menu.className='task-options';menu.dataset.write='';
  const toggle=document.createElement('summary');toggle.textContent='⋯';toggle.setAttribute('aria-label','Options for '+task.title);
  const choices=document.createElement('div');choices.className='task-option-list';
  const verify=button('Move to Verify List','Move '+task.title+' to Verify List',()=>changeTask(task,()=>moveToVerify(task.id)));
  const move=button('Send task to Apply','Send '+task.title+' to Apply',()=>changeTask(task,()=>boardSetAssignee(name,task.id,'me')));
  const remove=button('Delete task','Delete task '+task.title,()=>changeTask(task,()=>guard(()=>update(task.id,{status:'archived'}))));
  verify.disabled=move.disabled=remove.disabled=!writable()||pendingWrites.has(task.id);
  choices.append(verify,move,remove);menu.append(toggle,choices);
  menu.onkeydown=event=>{if(event.key==='Escape'&&menu.open){event.stopPropagation();menu.open=false;toggle.focus()}};
  return menu;
 }
 function workControls(name,body){
  const rows=workRows(name),list=body.querySelector('.pp-mid'),tasksList=list.querySelector('ol');
  const queueHeading=document.createElement('h3');queueHeading.className='work-list-heading';queueHeading.textContent='Tasks';list.prepend(queueHeading);
  const review=document.createElement('section');review.className='task-review';review.setAttribute('aria-label','Verify');
  const reviewHeading=document.createElement('h3');reviewHeading.className='work-list-heading';reviewHeading.textContent='Verify';
  const reviewList=document.createElement('ol');reviewList.className=tasksList.className;review.append(reviewHeading,reviewList);
  for(const li of [...tasksList.children]){
   const task=rows.find(row=>row.task.id===li.dataset.iid)?.task;if(!task)continue;
   const working=workInFlight.has(task.id);
   if(working||task.codexReview){
    li.querySelector('.pp-n')?.remove();
    if(working){const status=document.createElement('span');status.className='muted verify-progress';status.textContent='In progress';li.append(status)}
    else{
     const verify=button('✓','Verify and mark '+task.title+' done',()=>changeTask(task,()=>guard(()=>update(task.id,{status:'done',doneAt:new Date().toISOString(),codexReview:false}))));
     verify.classList.add('verify-task');verify.disabled=!writable()||pendingWrites.has(task.id);li.append(verify);
    }
    reviewList.append(li);continue;
   }
   const selected=selection(name).has(task.id);
   const select=button(selected?'Selected':'Select',(selected?'Deselect ':'Select ')+task.title,event=>{
    const ids=selection(name);if(ids.has(task.id))ids.delete(task.id);else ids.add(task.id);
    const on=ids.has(task.id),control=event.currentTarget;
    control.textContent=on?'Selected':'Select';control.classList.toggle('empty',!on);
    control.setAttribute('aria-pressed',String(on));control.setAttribute('aria-label',(on?'Deselect ':'Select ')+task.title);
   },false);
   select.classList.toggle('empty',!selected);select.setAttribute('aria-pressed',String(selected));select.disabled=!writable()||pendingWrites.has(task.id);
   li.append(select,taskOptions(name,task));
  }
  if(reviewList.children.length)list.prepend(review);
  if(queue||rows.some(({task})=>prepared(task))){
   const auto=button(queue&&!queue.paused?'Pause auto run':'Auto run','Auto run prepared tasks',()=>run(name));
   auto.classList.add('btn');auto.disabled=!writable()||!!queue?.paused||(!queue&&SessionProjectChats.busy);
   auto.setAttribute('aria-pressed',String(!!queue&&!queue.paused));$('pp-acts').append(auto);
  }
 }
 function enhance(name,mode){if(queue&&(mode!=='work'||name!==queue.name||!active(name)))pause();const rows=SessionProjectBacklogs.items(name),body=$('pp-body');
  if(mode==='work')workControls(name,body);
  else for(const li of body.querySelectorAll('[data-iid]')){
   const row=rows.find(row=>row.task.id===li.dataset.iid);if(!row)continue;const task=row.task;
    // Apply: the owner does Me tasks by hand, marks them done and attaches the skills used (see projectSkills)
    const done=task.status==='done',finish=button(done?'Done ✓':'Mark done',(done?'Mark not done: ':'Mark done: ')+task.title,async()=>{try{await update(task.id,done?{status:'todo',doneAt:null}:{status:'done',doneAt:new Date().toISOString()});render()}catch{toast('Could not save. Try again.')}});finish.classList.add('task-done-button');finish.classList.toggle('empty',!done);finish.setAttribute('aria-pressed',String(done));li.append(finish);
    const count=new Set(task.skills||[]).size;li.append(button(count?count+' skill'+(count===1?'':'s'):'+ Add skills','Skills for '+task.title,()=>{editing=task.id;selectedSkills=new Set((task.skills||[]).map(value=>T(value)?.id||tasks.find(item=>typeOf(item)==='skill'&&item.title===value)?.id||value));category='All';skills.querySelector('[role=status]').textContent='';renderSkills();skills.showModal()}));
   const remove=button('×','Remove '+task.title,async()=>{try{await update(task.id,{status:'archived'});render()}catch{toast('Could not remove task.')}});remove.className='pp-x';li.append(remove);
  }
  if(writable())ppDragInit(body.querySelector('.pp-mid > ol'),order=>{const shown=new Set(order),all=rows.map(row=>row.task.id);let index=0;projSave(name,{taskOrder:all.map(id=>shown.has(id)?order[index++]:id)})});
 }
 SessionTV.hooks.after('project:panel',(task,name,mode)=>enhance(name,mode));
 SessionTV.hooks.before('guide:open',pause);SessionTV.hooks.before('settings:open',pause);
 addEventListener('pagehide',pause);addEventListener('sessiontv:auth',()=>{pause();skills.close();editing=null;selections.clear();workInFlight.clear()});
 globalThis.SessionTaskControls={run,pause,begin,finish,get running(){return !!queue}};
})();
