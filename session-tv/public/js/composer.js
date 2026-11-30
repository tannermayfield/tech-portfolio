/* Shared TV chat composer. Attachments are text or raster images. */
(() => {
 const extensions=new Set(['txt','md','csv','json','py','js','ts','html','css','sql']);
 const limit=10000,imageLimit=2*1024*1024;
 const imageTypes=new Set(['image/png','image/jpeg','image/webp']);
 let files=[],context='',scheduled=false,accessPopup=null;
 const drafts=new Map();
 const draftPrefix='sessiontv.projectDraft.';
 let draftChat;
 const privateUser=()=>globalThis.SessionWorkspace?.mode==='private';
 function saveDraft(chat,text){
  if(text)drafts.set(chat,text);else drafts.delete(chat);
  if(!chat?.startsWith(draftPrefix))return;
  try{if(text)sessionStorage.setItem(chat,text);else sessionStorage.removeItem(chat)}catch{}
 }
 function loadDraft(chat){
  if(drafts.has(chat))return drafts.get(chat);
  if(chat?.startsWith(draftPrefix)){
   try{return sessionStorage.getItem(chat)||''}catch{}
  }
  return '';
 }
 function state(){
  const task=typeof current!=='undefined'&&typeof T==='function'?T(current?.active):null;
  const section=typeof current!=='undefined'&&current?current.mood:'class';
  const mode=section==='project'&&task&&typeof projMode==='function'?projMode(task):'study';
  return {section,mode,task,key:[section,task?.id||'',mode].join('|')};
 }
 const button=(text,label)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.setAttribute('aria-label',label||text);return b};
 function notify(text){if(typeof toast==='function')toast(text);else document.getElementById('composer-status').textContent=text}
 function chips(){const area=document.querySelector('#coach-form .composer-attachments');if(!area)return;area.replaceChildren();for(const file of files){const chip=document.createElement('span');chip.className='composer-file';const name=document.createElement('span');name.textContent=file.name;const remove=button('×','Remove '+file.name);remove.onclick=()=>{files=files.filter(value=>value!==file);chips()};chip.append(name,remove);area.append(chip)}area.hidden=!files.length;}
 function read(file,asImage=false){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(Error('Could not read '+file.name));asImage?reader.readAsDataURL(file):reader.readAsText(file)})}
 async function attach(list){
  if(!privateUser())return;
  const key=context,selected=Array.from(list||[]);
  const isImage=file=>state().section==='project'&&state().mode!=='client'&&imageTypes.has(file.type);
  if(selected.some(file=>!isImage(file)&&!extensions.has(file.name.split('.').pop().toLowerCase())))return notify('Attach text or code files, or PNG, JPEG and WebP images in project chats.');
  const images=selected.filter(isImage),texts=selected.filter(file=>!isImage(file));
  if(images.length+files.filter(file=>file.image).length>1||images.some(file=>file.size>imageLimit))return notify('Attach one image up to 2 MB per message.');
  if(texts.reduce((size,file)=>size+file.size,0)+files.filter(file=>!file.image).reduce((size,file)=>size+file.size,0)>limit)return notify('Text attachments must total 10 KB or less.');
  try{
   const added=await Promise.all(selected.map(async file=>isImage(file)?{name:file.name,image:await read(file,true),size:file.size}:{name:file.name,text:await read(file),size:file.size}));
   if(!privateUser()||context!==key)return;
   if(added.some(file=>file.text?.includes('\0')))return notify('Only readable text and code files are supported for documents.');
   const combined=[...files,...added];
   if(combined.filter(file=>file.image).length>1)return notify('Attach one image per message.');
   if(combined.filter(file=>!file.image).reduce((sum,file)=>sum+Math.max(file.size,file.text.length),0)>limit)return notify('Text attachments must total 10 KB or less.');
   files=combined;chips();
  }catch(error){notify(error.message)}

 }
 const approvalOptions=[
  {value:'user',label:'Ask for approval',description:'Review each eligible permission request yourself.'},
  {value:'auto_review',label:'Approve for me',description:'Let Codex review eligible permission requests.'}
 ];
 const approvalKey=()=> 'sb.codexApproval:'+String(state().task?.course||'');
 function approvalMode(){return typeof recall==='function'&&recall(approvalKey(),'user')==='auto_review'?'auto_review':'user'}
 function approvalLabel(){return approvalOptions.find(option=>option.value===approvalMode()).label}
 function access(trigger){
  if(accessPopup){accessPopup.hidePopover?.();accessPopup.remove();accessPopup=null;trigger.setAttribute('aria-expanded','false');return}
  const panel=document.createElement('div');accessPopup=panel;panel.className='composer-access-popup composer-approval-picker';panel.id='composer-access-popup';panel.setAttribute('aria-label','Codex approval mode');panel.setAttribute('role','group');panel.setAttribute('popover','auto');
  for(const option of approvalOptions){
   const selected=option.value===approvalMode(),choice=button('',option.label);
   choice.setAttribute('aria-pressed',String(selected));
   const title=document.createElement('strong');title.textContent=option.label;
   const detail=document.createElement('small');detail.textContent=option.description;
   const mark=document.createElement('span');mark.textContent=selected?'✓':'';mark.setAttribute('aria-hidden','true');
   choice.append(title,detail,mark);choice.onclick=()=>{if(typeof store==='function')store(approvalKey(),option.value);trigger.textContent=approvalLabel();trigger.setAttribute('aria-label',approvalLabel());access(trigger);trigger.focus()};panel.append(choice);
  }
  document.body.append(panel);panel.showPopover?.();trigger.setAttribute('aria-expanded','true');
  const bounds=trigger.getBoundingClientRect(),size=panel.getBoundingClientRect();
  panel.style.left=Math.max(12,Math.min(bounds.left,innerWidth-size.width-12))+'px';
  panel.style.top=Math.max(12,bounds.top-size.height-8)+'px';
  panel.addEventListener('toggle',event=>{if(event.newState==='closed'){panel.remove();if(accessPopup===panel)accessPopup=null;trigger.setAttribute('aria-expanded','false')}});
 }
 function mount(){
  const form=document.getElementById('coach-form'),input=document.getElementById('coach-input'),send=document.getElementById('coach-send');if(!form||!input||!send)return;
  const info=state();
  const owner=privateUser()?globalThis.SessionCloud?.user?.id:null;
  const chat=info.section==='project'&&info.task
   ?(owner?draftPrefix:'project.')+JSON.stringify([owner,info.task.course||'Project',info.mode])
   :null;
  if(draftChat!==chat){
   if(draftChat!==undefined)saveDraft(draftChat,input.value);
   input.value=loadDraft(chat);
   input.style.height='auto';
   if(input.value&&input.scrollHeight)input.style.height=Math.min(160,input.scrollHeight)+'px';
   draftChat=chat;
  }
  if(context!==info.key){context=info.key;files=[];accessPopup?.remove();accessPopup=null}
  let main=form.querySelector('.composer-input-row');
  if(!main){
   form.classList.add('session-composer');main=document.createElement('div');main.className='composer-input-row';
   const bottom=document.createElement('div');bottom.className='composer-bottom';const left=document.createElement('div');left.className='composer-left';const right=document.createElement('div');right.className='composer-right';bottom.append(left,right);
   const area=document.createElement('div');area.className='composer-attachments';area.hidden=true;const status=document.createElement('span');status.id='composer-status';status.className='sr-only';status.setAttribute('role','status');
   const picker=document.createElement('input');picker.type='file';picker.multiple=true;picker.accept=[...extensions].map(ext=>'.'+ext).join(',');picker.hidden=true;picker.id='composer-files';picker.onchange=()=>{attach(picker.files);picker.value=''};
   const plus=button('+','Attach text or code files, up to 10 KB total');plus.className='composer-plus';plus.innerHTML='<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M12 4v16M4 12h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';plus.title='Attach text or code files · 10 KB total';plus.onclick=()=>{picker.accept=[...[...extensions].map(ext=>'.'+ext),...(state().section==='project'&&state().mode!=='client'?imageTypes:[])].join(',');picker.click()};
   const permission=button(approvalLabel());permission.className='composer-access';permission.setAttribute('aria-controls','composer-access-popup');permission.setAttribute('aria-expanded','false');permission.onclick=()=>access(permission);
   left.append(plus,permission);form.append(area,main,bottom,picker,status);
  }
  const left=form.querySelector('.composer-left'),right=form.querySelector('.composer-right');
  if(input.parentElement!==main)main.append(input);
  const work=info.section==='project'&&info.mode==='work';form.classList.toggle('composer-work',work);form.dataset.composerSection=info.section;
  const plus=left.querySelector('.composer-plus'),permission=left.querySelector('.composer-access');if(plus.hidden!==!privateUser())plus.hidden=!privateUser();if(permission.textContent!==approvalLabel()){permission.textContent=approvalLabel();permission.setAttribute('aria-label',approvalLabel());}const hideAccess=!work||!privateUser();if(permission.hidden!==hideAccess)permission.hidden=hideAccess;
  let thinking=right.querySelector('.composer-study-effort');
  const usesStudy=info.section!=='project'||info.mode==='client';
  if(usesStudy){
   if(!thinking){thinking=document.createElement('select');thinking.className='composer-study-effort';thinking.setAttribute('aria-label','Thinking effort');for(const [value,label] of [['medium','Medium']]){const option=document.createElement('option');option.value=value;option.textContent=label;thinking.append(option)}right.prepend(thinking)}
   const source=globalThis.SessionStudyChats?.state,study=typeof source==='function'?source():source;thinking.value='medium';thinking.disabled=true;thinking.title='Medium thinking';if(thinking.hidden)thinking.hidden=false;
  }else if(thinking&&!thinking.hidden)thinking.hidden=true;
  const controls=form.querySelector('.project-model-controls');if(controls&&controls.parentElement!==right)right.append(controls);
  const speech=form.querySelector('.speech-controls');if(speech&&speech.parentElement!==right)right.append(speech);
  if(send.parentElement!==right)right.append(send);else if(send.nextElementSibling&&!send.nextElementSibling.matches('#project-stop'))right.append(send);
    const stop=form.querySelector('#project-stop');if(stop&&stop.parentElement!==right)right.append(stop);
  const studySource=globalThis.SessionStudyChats?.state,study=typeof studySource==='function'?studySource():studySource,busy=usesStudy?!!study?.busy:!!stop&&!stop.hidden;
  const typed=!!input.value.trim()||files.length>0,kind=busy?'stop':typed?'send':'voice';
  if(send.dataset.composerDisabled===undefined||String(send.disabled)!==send.dataset.composerDisabled)send.dataset.composerProviderDisabled=String(send.disabled);
  const disabled=busy?false:!typed?true:usesStudy?!study?.ready:form.dataset.providerReady!==undefined?form.dataset.providerReady!=='true':send.dataset.composerProviderDisabled==='true';
  if(send.disabled!==disabled)send.disabled=disabled;send.dataset.composerDisabled=String(disabled);
  const label=busy?'Stop response':typed?'Send message':'Voice mode coming soon';send.setAttribute('aria-label',label);send.title=label;send.classList.toggle('composer-future-voice',kind==='voice');
  if(send.dataset.composerKind!==kind){send.dataset.composerKind=kind;send.innerHTML=kind==='stop'?'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/></svg>':kind==='voice'?'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 10v4m4-8v12m4-15v18m4-15v12m4-8v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>':'<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'}
  if(!send.dataset.composerClick){send.dataset.composerClick='true';send.addEventListener('click',event=>{
   const {section,mode}=state(),project=section==='project'&&mode!=='client',study=globalThis.SessionStudyChats?.state,stop=form.querySelector('#project-stop');const busy=project?!!stop&&!stop.hidden:!!study?.busy;
   if(busy){event.preventDefault();event.stopImmediatePropagation();if(project)globalThis.SessionCompanion?.cancel();else globalThis.SessionStudyChats?.stop();return}
   if(!input.value.trim()&&!files.length){event.preventDefault();event.stopImmediatePropagation()}
  },true);input.addEventListener('input',()=>{if(draftChat!==undefined)saveDraft(draftChat,input.value);schedule()})}  chips();
 }
 // Avoid rebuilding chips or inputs during unrelated DOM changes.
 function schedule(){if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount()})}
 const observer=new MutationObserver(records=>{if(context!==state().key||records.some(record=>record.target.closest?.('#coach-wrap,#coach-form')||Array.from(record.addedNodes).some(node=>node.id==='coach-form')))schedule()});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-view']});
 // Rendering attachments must not itself restart the observer indefinitely.
 const originalChips=chips;let fileSignature='';chips=()=>{const signature=context+'|'+files.map(f=>f.name+':'+f.size).join('|');if(signature===fileSignature)return;fileSignature=signature;originalChips()};
 globalThis.SessionComposer={approvalMode,peekAttachments(){return files.map(({name,text,image})=>image?{name,image}:{name,text})},consumeAttachments(){const result=files.map(({name,text,image})=>image?{name,image}:{name,text});files=[];chips();return result},get attachments(){return files.map(({name,text,image})=>image?{name,image}:{name,text})},attach};
 globalThis.SessionTV?.hooks.after('work:render',mount);
 addEventListener('sessiontv:auth',()=>{
  drafts.clear();draftChat=undefined;
  const input=document.getElementById('coach-input');if(input){input.value='';input.style.height='auto'}
  files=[];context='';fileSignature='';accessPopup?.remove();accessPopup=null;schedule();
 });mount();
})();
