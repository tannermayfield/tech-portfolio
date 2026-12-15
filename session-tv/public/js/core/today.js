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
function todayAddedIds(day=gdYmd(new Date())){const saved=recall('sb.todayAdded');return new Set(saved?.day===day&&Array.isArray(saved.ids)?saved.ids:[])}
function todayToggle(id){const day=gdYmd(new Date()),ids=todayAddedIds(day);if(ids.has(id))ids.delete(id);else ids.add(id);store('sb.todayAdded',{day,ids:[...ids]});renderToday()}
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
  // Due today is always in the plan; Past due and Due soon only when added for today (see todayToggle)
  const added=todayAddedIds(today);
  const planned=[...dueToday,...pastDue.filter(t=>added.has(t.id)),...soon.filter(t=>added.has(t.id))];
  const classwork=[...planned,...soon.filter(t=>!added.has(t.id))]; // skills are boosted for work you're doing today and work due soon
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
    if(classTask)reason=`For ${courseFields(classTask.course||'').code||'class'} · ${classTask.title}`;
    else if(used==null)reason='New skill';
    else if(studiedSince)reason='Studied in class';
    else reason=`Review · ${daysSince}d ago`;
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
  const order=[...planned.map(t=>t.id),...skills.map(s=>s.id),...projects.map(p=>p.id)];
  // done today: finished classwork and project work, and skills practiced today
  const doneToday=at=>learnValid(at)&&gdYmd(new Date(at))===today;
  const done=tasks.filter(t=>['class','project'].includes(typeOf(t))&&doneToday(t.doneAt)&&(typeOf(t)==='class'||projectOwner(t)==='me')).length
    +records.filter(r=>doneToday(r.lastPracticed)).length;
  return {today,classes:{dueToday,pastDue,soon,planned,added},skills,projects,openApply:apply.slice(0,TODAY_PROJECT_LIMIT),order,done};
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
  const plan=todayPlan(),num=new Map(plan.order.map((id,i)=>[id,i+1])),next=todayNext(1,plan);
  const playing=TV.todayPos!=null||(TV.todayPos===undefined&&plan.order.includes(current?.active));
  const keepOpen=new Set([...el.querySelectorAll('details[open]')].map(d=>d.dataset.group)); // re-render keeps dropdowns as they were
  const total=plan.done+plan.order.length,pct=total?Math.round(plan.done/total*100):0;
  const now=new Date(),day=now.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
  const isNow=id=>playing&&id===current?.active;
  const tag=id=>isNow(id)?'<span class="td-tag">Now</span>':id===next?'<span class="td-tag">Up next</span>':'';
  // a planned row: its place in the play order, the title, one line of detail
  const row=(id,title,meta,after='')=>`<li class="td-item${isNow(id)?' is-now':''}${id===next?' is-next':''}"><button type="button" class="td-row" data-play="${esc(id)}"><span class="td-n" aria-hidden="true">${num.get(id)||''}</span><span class="td-t">${esc(title)}</span><small class="td-m">${meta}</small>${tag(id)}</button>${after}</li>`;
  const classMeta=t=>[esc(courseFields(t.course||'').code||''),t.canvas?.missing?'<b class="td-late">Missing</b>':'',esc(fmtDue(t))].filter(Boolean).join(' · ');
  const studyBtn=t=>learnWritable()&&learningTopics(t).length?`<button type="button" class="td-mini" data-study="${esc(t.id)}" data-write title="Mark studied">✓</button>`:'';
  const addBtn=t=>`<button type="button" class="td-mini" data-toggle="${esc(t.id)}" data-write aria-label="Add ${esc(t.title)} to today" title="Add to today">+ Add</button>`;
  const removeBtn=t=>`<button type="button" class="td-mini" data-toggle="${esc(t.id)}" data-write aria-label="Remove ${esc(t.title)} from today" title="Remove from today">×</button>`;
  const optional=t=>`<li class="td-item td-opt"><span class="td-row td-static"><span class="td-t">${esc(t.title)}</span><small class="td-m">${classMeta(t)}</small></span>${addBtn(t)}</li>`;
  const drop=(key,label,list,cls='')=>list.length
    ?`<details class="td-drop${cls}" data-group="${key}"${keepOpen.has(key)?' open':''}><summary><span>${label}</span><span class="td-count">${list.length}</span></summary><ol>${list.map(optional).join('')}</ol></details>`
    :`<div class="td-drop td-drop-empty${cls}"><span>${label}</span><span class="td-count">0</span></div>`;
  const head=(k,label,count,hint)=>`<header class="td-col-head"><h3 id="td-h-${k}" title="${esc(hint)}">${label}</h3><span class="td-count">${count}</span><button type="button" class="td-all" data-menu="${k}">View all ›</button></header>`;
  const {dueToday,planned,added}=plan.classes,pastDue=plan.classes.pastDue.filter(t=>!added.has(t.id)),soon=plan.classes.soon.filter(t=>!added.has(t.id)); // added work moves up into today
  const classRows=planned.map(t=>row(t.id,t.title,classMeta(t),studyBtn(t)+(added.has(t.id)?removeBtn(t):''))).join('');
  const skillRows=plan.skills.map(s=>row(s.id,s.skill.title,`<span class="td-stage">${LVL_TAG(skillLevel(s.skill))}</span>${esc(s.reason)}`)).join('');
  const projectRows=plan.projects.map(p=>row(p.id,p.task.title,`${esc(p.task.course||'Project')} · ${esc(p.uses.join(', '))}`)).join('');
  const otherApply=plan.openApply.filter(t=>!plan.projects.some(p=>p.id===t.id));
  el.innerHTML=`<header class="td-top">
      <div class="td-brand"><span class="gd-logo">Session<b>TV</b></span><h2 id="today-heading">Today</h2><span class="td-date">${esc(day)}</span></div>
      <div class="td-progress" role="group" aria-label="Today's progress"><div class="td-progress-num"><b>${plan.done}</b> of ${total} done</div><div class="td-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="${pct}% of today's plan done"><i style="width:${pct}%"></i></div></div>
      <div class="td-acts"><button type="button" class="btn primary" id="today-play"${plan.order.length?'':' disabled'} title="Turn the channel knob to move through today's plan in order">${playing?'▶ Continue':'▶ Play today'}</button><button type="button" class="sheet-x" id="today-x" aria-label="Close Today">×</button></div>
    </header>
    <div class="td-grid">
      <section class="td-col" aria-labelledby="td-h-class">${head('class','Classes',planned.length,'Due today, plus anything you add from Past due or Due soon')}
        <h4 class="td-sub-h">Due today <span class="td-count">${dueToday.length}</span>${planned.length>dueToday.length?` <span class="td-plus">+ ${planned.length-dueToday.length} added</span>`:''}</h4>${classRows?`<ol>${classRows}</ol>`:''}
        ${drop('late','Past due',pastDue,' late')}${drop('soon',`Due soon · ${TODAY_SOON_DAYS} days`,soon)}</section>
      <section class="td-col" aria-labelledby="td-h-skill">${head('skill','Skills',plan.skills.length,'Due for review by stage (New 1 day, Learned 3, Experienced 7, Mastered 14), and skills your classwork needs')}
        ${skillRows?`<ol>${skillRows}</ol>`:''}</section>
      <section class="td-col" aria-labelledby="td-h-project">${head('project','Projects',plan.projects.length,"Apply tasks that use a skill you practiced or studied today or yesterday")}
        ${projectRows?`<ol>${projectRows}</ol>`:''}${otherApply.length?`<p class="td-sub-h">Other Apply tasks</p><ul class="td-chips">${otherApply.map(t=>`<li><button type="button" class="td-chip" data-open="${esc(t.id)}" title="${esc(t.course||'')}">${esc(t.title)}</button></li>`).join('')}</ul>`:''}</section>
    </div>`;
  el.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>playToday(b.dataset.play));
  el.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>tune(b.dataset.open));
  el.querySelectorAll('[data-toggle]').forEach(b=>b.onclick=()=>todayToggle(b.dataset.toggle));
  el.querySelectorAll('[data-menu]').forEach(b=>b.onclick=()=>b.dataset.menu==='class'&&globalThis.SessionHomework?SessionHomework.open():openSectionMenu(b.dataset.menu));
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
