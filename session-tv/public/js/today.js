/* A private daily agenda built from current assignments and confirmed activity. */
(() => {
 const panel=document.createElement('dialog');
 panel.id='today';panel.className='confirm-dlg';panel.setAttribute('aria-labelledby','today-heading');
 panel.innerHTML='<section class="today-inner"><header class="today-head"><h2 id="today-heading">Today</h2><button type="button" class="btn ghost" data-back>← Back</button></header><div class="today-body"></div></section>';
 document.body.append(panel);
 let opener=null;
 const daily=()=>new Date();
 function element(parent,tag,value){
  const node=document.createElement(tag);
  if(value)node.textContent=value;
  parent.append(node);return node;
 }
 function button(parent,label,action,write=false){
  const control=element(parent,'button',label);control.type='button';control.className='btn ghost';control.onclick=action;
  if(write)control.dataset.write='';
  return control;
 }
 const writable=()=>!SessionWorkspace.readOnly&&SessionWorkspace.mode==='private';
 const validDate=at=>typeof at==='string'&&Number.isFinite(Date.parse(at));
 const later=(a,b)=>validDate(b)&&(!validDate(a)||Date.parse(b)>Date.parse(a))?b:a;
 const nameKey=value=>String(value||'').trim().toLocaleLowerCase();
 function skills(){
  if(!globalThis.SessionSkills)return [];
  return SessionSkills.categories().flatMap(category=>SessionSkills.channels(category));
 }
 function topicsFor(task){
  if(typeOf(task)==='skill')return [task.course||task.title];
  return (Array.isArray(task.skills)?task.skills:[]).map(projSkillTitle).filter(Boolean);
 }
 function records(){
  const channels=skills();
  const items=new Map(channels.map(skill=>[skill.id,{skill,lastStudied:skill.lastStudied||null,lastPracticed:skill.lastPracticed||null,lastApplied:null}]));
  const byName=new Map();
  for(const record of items.values()){
   const key=nameKey(record.skill.title);
   if(byName.has(key))byName.set(key,null);
   else byName.set(key,record);
  }
  for(const task of [...tasks,...archived]){
   const type=typeOf(task);
   if(type==='class'&&validDate(task.studiedAt)){
    for(const reference of task.skills||[]){
     const topic=items.get(reference)||byName.get(nameKey(projSkillTitle(reference)));
     if(topic)topic.lastStudied=later(topic.lastStudied,task.studiedAt);
    }
   }
   if(type==='project'&&validDate(task.doneAt)&&['done','archived'].includes(task.status)){
    const project=projData(task.course);
    if((project.taskAssignments?.[task.id]||task.projectAssignee)==='ai'||task.codexReview)continue;
    for(const reference of task.skills||[]){
     const topic=items.get(reference)||byName.get(nameKey(projSkillTitle(reference)));
     if(topic)topic.lastApplied=later(topic.lastApplied,task.doneAt);
    }
   }
  }
  return [...items.values()].sort((a,b)=>{
   const latest=record=>[record.lastStudied,record.lastPracticed,record.lastApplied].filter(validDate).sort().at(-1)||'';
   return latest(a).localeCompare(latest(b))||a.skill.title.localeCompare(b.skill.title);
  });
 }
 function writeStudy(task,showMessage=true){
  if(!writable()||!task?.id||typeOf(task)!=='class')return;
  const doc=db?.doc('tasks/'+task.id);
  if(!doc)return;
  return guard(()=>doc.update({studiedAt:daily().toISOString()}),showMessage?'Study recorded':null);
 }
 function jump(id){
  panel.close();go('work');tune(id,{cut:false});
 }
 function list(body,title,rows,empty){
  const section=element(body,'section');
  element(section,'h3',title);
  if(!rows.length){element(section,'p',empty);return null;}
  return element(section,'ul');
 }
 function render(){
  const body=panel.querySelector('.today-body');
  body.replaceChildren();
  const today=gdYmd(daily());
  const classwork=tasks.filter(task=>typeOf(task)==='class'&&
   (task.canvas?!task.canvas.submitted:task.status!=='done')).sort((a,b)=>
    Number(!!b.canvas?.missing)-Number(!!a.canvas?.missing)||
    (a.due||'9999').localeCompare(b.due||'9999')||
    (a.dueTime||'23:59').localeCompare(b.dueTime||'23:59'));
  const priority=classwork.filter(task=>task.canvas?.missing||task.due&&task.due<=today);
  const assignments=(priority.length?priority:classwork).slice(0,8);
  const classList=list(body,'Class assignments',assignments,'No open class assignments.');
  for(const task of assignments){
   const row=element(classList,'li');
   button(row,task.title,()=>jump(task.id));
   element(row,'p',[courseLabel(task.course),task.canvas?.missing?'Missing':null,task.due?fmtDue(task):'No due date'].filter(Boolean).join(' · '));
   if(writable()&&topicsFor(task).length){
    button(row,'Mark studied',async()=>{if(await writeStudy(task))render();},true);
   }
  }
  const learning=records();
  const practice=learning.filter(record=>{
   const used=[record.lastPracticed,record.lastApplied].filter(validDate).sort().at(-1);
   return !used||(validDate(record.lastStudied)&&Date.parse(record.lastStudied)>Date.parse(used))||daily().getTime()-Date.parse(used)>=7*86400000;
  }).slice(0,5);
  const practiceList=list(body,'Skills to practice',practice,learning.length?'Your recent practice is up to date.':'Add a skill to get practice suggestions.');
  for(const record of practice){
   const row=element(practiceList,'li');
   button(row,record.skill.title,()=>jump(record.skill.id));
   const status=[['Studied',record.lastStudied],['Practiced',record.lastPracticed],['Applied',record.lastApplied]]
    .map(([label,at])=>validDate(at)?label+' '+fmtDay(new Date(at)):null).filter(Boolean);
   element(row,'p',status.length?status.join(' · '):'No learning activity recorded');
  }
  const projects=tasks.filter(task=>typeOf(task)==='project'&&!['done','archived'].includes(task.status)&&
   (projData(task.course).taskAssignments?.[task.id]||task.projectAssignee)!=='ai');
  const applications=projects.flatMap(task=>learning
   .filter(record=>topicsFor(task).some(topic=>nameKey(topic)===nameKey(record.skill.title)))
   .map(record=>({task,skill:record.skill}))).slice(0,5);
  const plan=list(body,'Apply skills in projects',applications,'Link a skill to an open Apply task to see a project suggestion.');
  for(const {task,skill} of applications){
   const row=element(plan,'li');
   button(row,task.title,()=>jump(task.id));
   element(row,'p',task.course+' · Practice '+skill.title);
  }
 }
 function open(event){
  opener=event?.currentTarget||document.activeElement;
  render();if(!panel.open)panel.showModal();
 }
 panel.querySelector('[data-back]').onclick=()=>panel.close();
 panel.addEventListener('close',()=>opener?.isConnected&&opener.focus());
 SessionTV.hooks.after('guide:render',()=>{
  const brand=document.querySelector('#tv-guide .gd-brand');
  if(!brand||brand.querySelector('#today-open'))return;
  const control=button(brand,'Today',open);
  control.id='today-open';control.setAttribute('aria-label','Open Today screen');
 });
 addEventListener('sessiontv:auth',()=>{
  if(panel.open)panel.close();
  panel.querySelector('.today-body').replaceChildren();
 });
 SessionTV.hooks.after('work:render',()=>{
  const header=$('focus');
  if(header&&!header.querySelector('[data-today]')){
   const control=button(header,'Today',open);control.dataset.today='';
  }
  if(panel.open)render();
 });
  function contextFor(topics){
  if(!writable()||!topics.length)return [];
  return records().filter(({skill})=>topics.some(topic=>nameKey(skill.title)===nameKey(topic))).slice(0,6)
   .map(({skill,lastStudied,lastPracticed,lastApplied})=>({topic:skill.title,lastStudied,lastPracticed,lastApplied}));
 }
 globalThis.SessionLearning={records,topicsFor,contextFor,recordStudy(task){
  if(!writable())return;
  if(typeOf(task)==='class')return writeStudy(task,false);
  if(typeOf(task)==='skill')SessionSkills.study(task.skillChannel?task.id:skillChannelId(catOf(task),task.course||task.title));
 }};
})();
