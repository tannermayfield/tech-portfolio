/* ---------- Today: the start screen, and the playlist the channel knob steps through ----------
   Classes: past due, due today, then due in the next TODAY_SOON_DAYS days.
   Skills: spaced repetition by stage (see REVIEW_DAYS), with skills tagged on upcoming classwork first.
   Projects: open Apply (Me) tasks that use a skill practiced or studied today or yesterday.
   todayPlan().order is the play order: Start → Today → Play, and each knob turn opens the next item. */
const TODAY_SOON_DAYS=3;
const REVIEW_DAYS={1:1,2:3,3:7,4:14}; // days until a skill is due again: New, Learned, Experienced, Mastered
const TODAY_SKILL_LIMIT=6,TODAY_NEW_SKILLS=2,TODAY_PROJECT_LIMIT=5; // reviews come before new skills, and only a couple of new ones a day

/* ---------- learning activity: when each skill was last studied (classwork), practiced (skill chat) and applied (project) ---------- */
const learnValid=at=>typeof at==='string'&&Number.isFinite(Date.parse(at));
const learnLater=(a,b)=>learnValid(b)&&(!learnValid(a)||Date.parse(b)>Date.parse(a))?b:a;
const learnKey=value=>String(value||'').trim().toLocaleLowerCase();
const learnWritable=()=>!SessionWorkspace.readOnly&&SessionWorkspace.mode==='private';
function learningTopics(task){
  if(typeOf(task)==='skill')return [task.course||task.title];
  return (Array.isArray(task.skills)?task.skills:[]).map(projSkillTitle).filter(Boolean);
}
function projectOwner(task){return projData(task.course).taskAssignments?.[task.id]||task.projectAssignee||''}
function learningRecords(){
  const channels=globalThis.SessionSkills?SessionSkills.categories().flatMap(category=>SessionSkills.channels(category)):[];
  const items=new Map(channels.map(skill=>[skill.id,{skill,lastStudied:skill.lastStudied||null,lastPracticed:skill.lastPracticed||null,lastApplied:null}]));
  const byName=new Map();
  for(const record of items.values()){const key=learnKey(record.skill.title);byName.set(key,byName.has(key)?null:record)} // a name in two categories is ambiguous
  const find=reference=>items.get(reference)||byName.get(learnKey(projSkillTitle(reference)));
  for(const task of [...tasks,...archived]){
    const type=typeOf(task);
    if(type==='class'&&learnValid(task.studiedAt))for(const reference of task.skills||[]){const topic=find(reference);if(topic)topic.lastStudied=learnLater(topic.lastStudied,task.studiedAt)}
    if(type==='project'&&learnValid(task.doneAt)&&['done','archived'].includes(task.status)&&projectOwner(task)!=='ai'&&!task.codexReview)
      for(const reference of task.skills||[]){const topic=find(reference);if(topic)topic.lastApplied=learnLater(topic.lastApplied,task.doneAt)}
  }
  return [...items.values()];
}
function recordClassStudy(task,message='Study recorded'){
  if(!learnWritable()||!task?.id||typeOf(task)!=='class'||!db)return;
  return guard(()=>db.doc('tasks/'+task.id).update({studiedAt:new Date().toISOString()}),message);
}
globalThis.SessionLearning={
  records:learningRecords,topicsFor:learningTopics,
  contextFor(topics){
    if(!learnWritable()||!topics.length)return [];
    return learningRecords().filter(({skill})=>topics.some(topic=>learnKey(skill.title)===learnKey(topic))).slice(0,6)
      .map(({skill,lastStudied,lastPracticed,lastApplied})=>({topic:skill.title,lastStudied,lastPracticed,lastApplied}));
  },
  recordStudy(task){
    if(!learnWritable())return;
    if(typeOf(task)==='class')return recordClassStudy(task,null);
    if(typeOf(task)==='skill')SessionSkills.study(task.skillChannel?task.id:skillChannelId(catOf(task),task.course||task.title));
  }
};

/* ---------- the plan ---------- */
function todayPlan(now=new Date()){
  const today=gdYmd(now),day=864e5;
  const soonEnd=gdYmd(new Date(now.getFullYear(),now.getMonth(),now.getDate()+TODAY_SOON_DAYS));
  const yesterday=gdYmd(new Date(now.getFullYear(),now.getMonth(),now.getDate()-1));
  // Classes: open work only (Canvas submission status wins over the local checkbox)
  const open=tasks.filter(t=>typeOf(t)==='class'&&t.status!=='archived'&&(t.canvas?t.canvas.submitted!==true:t.status!=='done'));
  const late=t=>t.canvas?.missing===true||!!(t.due&&dueAt(t)<now);
  const pastDue=open.filter(late).sort(byDue);
  const dueToday=open.filter(t=>!late(t)&&t.due===today).sort(byDue);
  const soon=open.filter(t=>!late(t)&&t.due>today&&t.due<=soonEnd).sort(byDue);
  const classwork=[...pastDue,...dueToday,...soon];
  // Skills: due for review by stage, or needed for classwork coming up
  const records=learningRecords();
  const forClass=new Map();
  for(const task of classwork)for(const topic of learningTopics(task)){
    const record=records.find(r=>r.skill.id===topic)||records.find(r=>learnKey(r.skill.title)===learnKey(topic));
    if(record&&!forClass.has(record))forClass.set(record,task);
  }
  let skills=records.map(record=>{
    const used=[record.lastPracticed,record.lastApplied].filter(learnValid).sort().at(-1)||null;
    const interval=REVIEW_DAYS[skillLevel(record.skill)]||1;
    const daysSince=used?Math.floor((now-Date.parse(used))/day):null;
    const overdue=used==null?Infinity:daysSince-interval; // ≥ 0 means a review is due
    const studiedSince=learnValid(record.lastStudied)&&(!used||Date.parse(record.lastStudied)>Date.parse(used));
    const classTask=forClass.get(record)||null;
    let reason='';
    if(classTask)reason=`For ${courseLabel(classTask.course||'')}: ${classTask.title}`;
    else if(used==null)reason='Not practiced yet';
    else if(studiedSince)reason='Studied in class since your last practice';
    else reason=`${LVL_NAMES[skillLevel(record.skill)]} · practiced ${daysSince===0?'today':daysSince===1?'yesterday':daysSince+' days ago'}`;
    return {id:record.skill.id,skill:record.skill,record,classTask,overdue,studiedSince,reason};
  }).filter(item=>item.classTask||item.overdue>=0||item.studiedSince);
  // order: needed for upcoming classwork, then reviews that are due (most overdue first), then studied since last practice, then new skills
  const rank=item=>item.classTask?0:item.overdue===Infinity?3:item.overdue>=0?1:2;
  skills.sort((a,b)=>rank(a)-rank(b)||(a.classTask&&b.classTask?classwork.indexOf(a.classTask)-classwork.indexOf(b.classTask):0)||(rank(a)===1?b.overdue-a.overdue:0)||a.skill.title.localeCompare(b.skill.title));
  const fresh=skills.filter(item=>rank(item)===3).slice(0,TODAY_NEW_SKILLS);
  skills=skills.filter(item=>rank(item)!==3).concat(fresh).slice(0,TODAY_SKILL_LIMIT);
  // Projects: open Apply (Me) tasks that use a skill practiced or studied today or yesterday
  const recent=new Set(records.filter(record=>[record.lastPracticed,record.lastStudied].filter(learnValid).some(at=>gdYmd(new Date(at))>=yesterday)).map(record=>learnKey(record.skill.title)));
  const apply=tasks.filter(t=>typeOf(t)==='project'&&!['done','archived'].includes(t.status)&&projectOwner(t)==='me').sort(byOrder);
  const projects=apply.map(task=>({id:task.id,task,uses:learningTopics(task).filter(topic=>recent.has(learnKey(topic)))}))
    .filter(item=>item.uses.length).slice(0,TODAY_PROJECT_LIMIT);
  const order=[...classwork.map(t=>t.id),...skills.map(s=>s.id),...projects.map(p=>p.id)];
  return {today,classes:{pastDue,dueToday,soon},skills,projects,openApply:apply.slice(0,TODAY_PROJECT_LIMIT),order};
}
/* where the knob goes next: the item after the open one, or (if it just dropped off the list) the one now in its place */
function todayNext(dir=1,plan=todayPlan()){
  const ids=plan.order;if(!ids.length)return null;
  if(TV.todayPos===null)return dir>0?ids[0]:ids[ids.length-1]; // Start was just pressed: play from the top (undefined, after a reload, continues from the open item)
  let i=ids.indexOf(current?.active);
  if(i>=0)i=(i+dir+ids.length)%ids.length;
  else if(TV.todayPos!=null)i=((dir>0?TV.todayPos:TV.todayPos-1)%ids.length+ids.length)%ids.length;
  else i=dir>0?0:ids.length-1;
  return ids[i];
}
function playToday(id){
  const ids=todayPlan().order;id=id||todayNext(1);if(!id)return;
  TV.todayPos=Math.max(0,ids.indexOf(id));
  tune(id);
}

/* ---------- the Today sheet ---------- */
function openToday(){return SessionTV.hooks.run('today:open',arguments,()=>{
  stopCut();sheetSnap();TV.mode='today';
  $('tv-guide').classList.remove('open');$('tv-settings').classList.remove('open');$('tv-today').classList.add('open');
  renderToday();renderPanel();renderSong();
})}
function renderToday(){return SessionTV.hooks.run('today:render',arguments,()=>{
  const el=$('tv-today');if(!el)return;
  const plan=todayPlan(),num=new Map(plan.order.map((id,i)=>[id,i+1])),next=todayNext(1,plan),playing=TV.todayPos!=null||(TV.todayPos===undefined&&plan.order.includes(current?.active));
  const now=new Date(),dateLine=now.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
  const now_=id=>playing&&id===current?.active;
  const row=(id,title,meta,extra='')=>`<li class="td-item${now_(id)?' is-now':''}${id===next?' is-next':''}">
      <button type="button" class="td-row" data-play="${esc(id)}"><span class="td-n" aria-hidden="true">${num.get(id)||''}</span><span class="td-t">${esc(title)}</span><small class="td-m">${meta}</small>${now_(id)?'<span class="td-tag">Now</span>':id===next?'<span class="td-tag">Up next</span>':''}</button>${extra}</li>`;
  const classRow=t=>{const canStudy=learnWritable()&&learningTopics(t).length;
    const meta=[esc(courseLabel(t.course||'')),t.canvas?.missing?'<b class="td-late">Missing</b>':'',esc(fmtDue(t))].filter(Boolean).join(' · ');
    return row(t.id,t.title,meta,canStudy?`<button type="button" class="btn ghost td-study" data-study="${esc(t.id)}" data-write>Mark studied</button>`:'')};
  const group=(label,list,cls='')=>`<div class="td-group${cls}"><h4>${label}<span class="td-count">${list.length}</span></h4>${list.length?`<ol>${list.map(classRow).join('')}</ol>`:'<p class="td-empty">Nothing here.</p>'}</div>`;
  const {pastDue,dueToday,soon}=plan.classes,classTotal=pastDue.length+dueToday.length+soon.length;
  const head=(k,label,count)=>`<header class="td-col-head"><h3>${label}</h3><span class="td-count">${count}</span><button type="button" class="td-all" data-menu="${k}">View all ›</button></header>`;
  const skillsHTML=plan.skills.length?`<ol>${plan.skills.map(s=>row(s.id,s.skill.title,`<span class="td-stage">${LVL_TAG(skillLevel(s.skill))}</span> ${esc(s.reason)}`)).join('')}</ol>`
    :`<p class="td-empty">${learningRecords().length?'No skills are due for review today.':'Add a skill to get practice suggestions.'}</p>`;
  const projectsHTML=plan.projects.length?`<ol>${plan.projects.map(p=>row(p.id,p.task.title,`${esc(p.task.course||'Project')} · Uses ${esc(p.uses.join(', '))}`)).join('')}</ol>`
    :`<p class="td-empty">No Apply tasks use a skill you practiced or studied today or yesterday.</p>${plan.openApply.length?`<p class="td-sub">Open Apply tasks</p><ul class="td-plain">${plan.openApply.map(t=>`<li><button type="button" class="td-link" data-open="${esc(t.id)}">${esc(t.title)}</button> <small>${esc(t.course||'')}</small></li>`).join('')}</ul>`:''}`;
  el.innerHTML=`<header class="td-top">
      <div class="td-brand"><span class="gd-logo">Session<b>TV</b></span><h2 id="today-heading">Today</h2><span class="td-date">${esc(dateLine)}</span></div>
      <p class="td-summary">${plan.order.length?`${plan.order.length} item${plan.order.length===1?'':'s'} in today's plan. Turn the channel knob to move through them in order.`:'Nothing is planned for today.'}</p>
      <div class="td-acts"><button type="button" class="btn primary" id="today-play"${plan.order.length?'':' disabled'}>${playing?'▶ Continue':'▶ Play today'}</button><button type="button" class="sheet-x" id="today-x" aria-label="Close Today">×</button></div>
    </header>
    <div class="td-grid">
      <section class="td-col" aria-labelledby="td-h-class">${head('class','Classes',classTotal).replace('<h3>','<h3 id="td-h-class">')}${group('Past due',pastDue,' late')}${group('Due today',dueToday)}${group(`Next ${TODAY_SOON_DAYS} days`,soon)}</section>
      <section class="td-col" aria-labelledby="td-h-skill">${head('skill','Skills',plan.skills.length).replace('<h3>','<h3 id="td-h-skill">')}<p class="td-sub">Due for review by stage, and skills your classwork needs</p>${skillsHTML}</section>
      <section class="td-col" aria-labelledby="td-h-project">${head('project','Projects',plan.projects.length).replace('<h3>','<h3 id="td-h-project">')}<p class="td-sub">Apply today's and yesterday's skills</p>${projectsHTML}</section>
    </div>`;
  el.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>playToday(b.dataset.play));
  el.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>tune(b.dataset.open));
  el.querySelectorAll('[data-menu]').forEach(b=>b.onclick=()=>openSectionMenu(b.dataset.menu));
  el.querySelectorAll('[data-study]').forEach(b=>b.onclick=async e=>{e.stopPropagation();const t=T(b.dataset.study);if(await recordClassStudy(t))renderToday()});
  $('today-play').onclick=()=>playToday();
  $('today-x').onclick=()=>closeSheets();
})}
/* a section's menu, from Today's "View all" or a work page's "← Classes menu" */
function openSectionMenu(k){
  if(!current)return;
  if(current.mood!==k){current.cur[current.mood]=current.active;current.mood=k;const keep=current.cur[k];current.active=keep&&allChannels(k).some(x=>x.id===keep)?keep:null;saveState();renderWork()}
  openGuide();
}
