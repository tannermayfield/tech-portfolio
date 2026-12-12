/* Send a reviewable brief to a Codex Cloud task using the user's existing account. */
(() => {
 const dialog=document.createElement('dialog');
 dialog.id='project-cloud';dialog.className='confirm-dlg';dialog.setAttribute('aria-labelledby','project-cloud-title');
 dialog.innerHTML='<div class="local-panel"><header class="row spread"><h2 id="project-cloud-title">Codex Cloud</h2><button type="button" class="btn ghost" data-close>Close</button></header><p data-repository></p><label for="project-cloud-brief">Project brief</label><textarea id="project-cloud-brief" rows="6" readonly></textarea><div class="row"><button type="button" class="btn ghost" data-copy>Copy brief</button><a class="btn primary" data-open target="_blank" rel="noopener noreferrer">Open Codex Cloud</a></div><form data-write><label for="project-cloud-link">Codex task or pull request link</label><input type="url" id="project-cloud-link" inputmode="url"><button type="submit" class="btn ghost">Save link</button></form><p role="status"></p></div>';
 document.body.append(dialog);
 const field=dialog.querySelector('#project-cloud-link');
 const brief=dialog.querySelector('#project-cloud-brief');
 const notice=dialog.querySelector('[role=status]');
 const link=dialog.querySelector('[data-open]');
 const allowed=()=>SessionWorkspace.mode==='private'&&!SessionWorkspace.readOnly;
 let project=null;
 function taskLink(value){
  try{
   const url=new URL(value);
   if(url.username||url.password||url.protocol!=='https:'||url.port)return '';
   if(url.hostname==='chatgpt.com'&&/^\/(?:c|codex\/(?:tasks|task))\/[A-Za-z0-9_-]+\/?$/.test(url.pathname))return url.origin+url.pathname;
   if(url.hostname==='github.com'&&/^\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*\/?$/.test(url.pathname))return url.origin+url.pathname;
  }catch{}
  return '';
 }
 function open(name,mode){
  if(!allowed())return;
  project=name;notice.textContent='';
  const data=projData(name);
  const repository=data.githubRepository;
  const modeLabel=mode==='apply'?'Apply':'Work';
  const repositoryLine=repository?.name?'Repository '+repository.name+(repository.branch?' · '+repository.branch:''):'Choose a repository in your Codex Cloud environment.';
  dialog.querySelector('[data-repository]').textContent=repositoryLine;
  const visible=boardItems(name).filter(({task,who})=>task.status!=='done'&&who===(mode==='apply'?'me':'ai')).slice(0,10);
  const skills=new Set(visible.flatMap(({task})=>SessionLearning.topicsFor(task)));
  const practice=SessionLearning.contextFor([...skills]);
  brief.value=[
   name+' · '+modeLabel,repositoryLine,
   mode==='apply'?'Coach me through these tasks with hints and questions. Let me do the implementation.':'Ask which task to work on if none has been selected. Report changes and checks for my review.',
   ...visible.map(({task})=>'- '+task.title),
   ...(skills.size?['Skills to apply · '+[...skills].join(', ')]:[]),
   ...(practice.length?['SessionTV learning activity (dates are records of activity)',...practice.map(record=>
    record.topic+' · '+[['Studied',record.lastStudied],['Practiced',record.lastPracticed],['Applied',record.lastApplied]]
     .filter(([,date])=>date).map(([label,date])=>label+' '+fmtDay(new Date(date))).join(' · '))]:[])
  ].join('\n');
  field.value=taskLink(data.codexCloudTask)||'';
  link.href=field.value||'https://chatgpt.com/codex';
  link.textContent=field.value?'Open saved link':'Open Codex Cloud';
  dialog.showModal();
 }
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.querySelector('[data-copy]').onclick=async()=>{
  try{await navigator.clipboard.writeText(brief.value);notice.textContent='Brief copied.'}
  catch{brief.select();notice.textContent='Copy the selected brief.'}
 };
 dialog.querySelector('form').onsubmit=async event=>{
  event.preventDefault();
  if(!allowed()||!project)return;
  const value=field.value.trim(),safe=taskLink(value);
  if(value&&!safe){notice.textContent='Use a Codex task link or a GitHub pull request link.';return;}
  const name=project;
  if(await projSave(name,{codexCloudTask:safe||null})&&project===name&&allowed()){
   link.href=safe||'https://chatgpt.com/codex';link.textContent=safe?'Open saved link':'Open Codex Cloud';
   notice.textContent=safe?'Link saved.':'Link cleared.';
  }
 };
 addEventListener('sessiontv:auth',()=>{project=null;brief.value='';field.value='';if(dialog.open)dialog.close();});
 SessionTV.hooks.after('project:panel',(_task,name,mode)=>{
  if(!allowed())return;
  const tools=$('pp-acts');if(!tools||tools.querySelector('[data-project-cloud]'))return;
  const button=document.createElement('button');button.type='button';button.className='btn ghost';
  button.dataset.projectCloud='';button.textContent='Codex Cloud';button.onclick=()=>open(name,mode);tools.append(button);
 });
})();
