/* Shared side-panel controls for study and project work. */
(() => {
 const area=$('work-mid'),panels=[['ws','Editor'],['pp','Backlog'],['study-podcast','Podcast']];
 let scope='',available=[],active='',controls;
 function paint(){
  for(const [id] of panels)if($(id))$(id).hidden=active!==id;
  $('ws-split').hidden=active!=='ws';
  if(active!=='pp')$('pp-detail').hidden=true;
  area.classList.toggle('split',!!active);
  area.classList.toggle('pp-on',active==='pp');
  area.classList.toggle('podcast-on',active==='study-podcast');
  if(controls)for(const button of controls.children)button.setAttribute('aria-pressed',String(button.dataset.panel===active));
  if(active==='ws')requestAnimationFrame(()=>WS.ed?.refresh());
  if(active==='pp')ppSyncHead();
 }
 function select(id){
  if(!available.includes(id))return;
  active=active===id?'':id;
  store('sb.chatPanel',{...recall('sb.chatPanel'),[scope]:active});paint();
 }
 function mount(){
  const task=T(current?.active),kind=task&&typeOf(task),host=$('focus');
  if(!area||!host||!scope&&(!kind||wrapping))return;
  scope=kind&&!wrapping?kind:'';
  const editor=scope==='skill'&&!!wsKindOf(task);
  available=scope==='project'?['pp']:scope?[...(editor?['ws']:[]),'study-podcast']:[];
  const remembered=recall('sb.chatPanel')[scope];
  active=available.includes(remembered)||remembered===''?remembered:editor?'ws':scope==='project'?'pp':'';
  controls?.remove();controls=null;
  if(available.length){
   controls=document.createElement('div');controls.className='chat-panel-controls';controls.setAttribute('aria-label','Side panels');controls.setAttribute('role','group');
   for(const [id,label] of panels.filter(([id])=>available.includes(id))){
    const button=document.createElement('button');button.type='button';button.className='btn ghost';button.textContent=label;button.dataset.panel=id;
    button.setAttribute('aria-controls',id);button.onclick=()=>select(id);controls.append(button);
   }
   host.append(controls);
  }
  if(scope==='class'||scope==='skill')globalThis.SessionStudyPodcasts?.mount(task);
  paint();
 }
 for(const [id,label] of panels){
  const header=$(id)?.querySelector('header');if(!header)continue;
  const button=document.createElement('button');button.type='button';button.className='btn ghost chat-panel-close';button.textContent='Close';button.setAttribute('aria-label','Close '+label.toLowerCase());
  button.onclick=()=>{select(id);controls?.querySelector('[data-panel="'+id+'"]')?.focus();};
  header.append(button);
 }
 SessionTV.hooks.after('work:render',()=>{if(typeof current!=='undefined')mount()});
 globalThis.SessionChatPanels=Object.freeze({
  openPodcast(task,source){
   if(!available.includes('study-podcast')||!globalThis.SessionStudyPodcasts)return false;
   if(active!=='study-podcast')select('study-podcast');
   SessionStudyPodcasts.draft(task,source);
   return true;
  }
 });
 if(typeof current!=='undefined'&&current)mount();
})();
