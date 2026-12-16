/* A study script from the active ChatGPT connection, with private audio playback. */
(() => {
 const panel=document.createElement('section');
 panel.className='glass workspace';panel.id='study-podcast';panel.hidden=true;panel.setAttribute('aria-labelledby','study-podcast-title');
 panel.innerHTML=`<header class="ws-head"><h3 id="study-podcast-title">Study podcast</h3></header>
 <div class="study-podcast-body"><form data-write hidden><label>Study source<textarea rows="5" maxlength="6000" placeholder="Paste notes, a reading excerpt, or assignment instructions" required></textarea></label>
 <button type="submit" class="btn primary">+ Generate podcast</button></form>
 <p role="status"></p><section hidden><h4></h4><button type="button" class="btn ghost">Load audio</button><audio controls preload="none" hidden></audio><details><summary>Transcript</summary><p class="study-podcast-script"></p></details></section></div>`;
 $('pp').after(panel);
 const form=panel.querySelector('form'),input=form.querySelector('textarea'),generate=form.querySelector('button'),status=panel.querySelector('[role=status]');
 const episode=panel.querySelector('.study-podcast-body section'),audio=episode.querySelector('audio'),load=episode.querySelector('button');
 const owner=()=>SessionWorkspace.mode==='private'&&!SessionWorkspace.readOnly?SessionCloud.user?.id:null;
 const keyOf=task=>typeOf(task)==='class'?'class:'+(task.course||task.id):'skill:'+task.id;
 let task,scope,run,audioUrl,epoch=0;
 const drafts=new Map();
 function clearAudio(){
  if(audioUrl)URL.revokeObjectURL(audioUrl);
  audioUrl=null;audio.removeAttribute('src');audio.hidden=true;load.hidden=false;
 }
 function episodeRecord(){return scope&&recall('sb.studyPodcasts')[scope];}
 function show(){
  const record=owner()&&episodeRecord();
  episode.hidden=!record;
  if(record){
   episode.querySelector('h4').textContent=record.title;
   episode.querySelector('.study-podcast-script').textContent=record.turns.map(turn=>'Host '+turn.speaker+': '+turn.text).join('\n\n');
  }
  form.hidden=!owner();
  generate.disabled=!!run||!owner();
 }
 function mount(next){
  const key=keyOf(next);
  if(scope===key&&task?.id===next.id)return;
  if(scope&&owner())drafts.set(scope,input.value);
  clearAudio();task=next;scope=key;epoch++;
  input.value=drafts.get(key)||'';status.textContent=owner()?'':'Sign in to use study podcasts.';
  show();
 }
 async function request(path,{method='GET',body,type,signal}={}){
  const session=owner(),token=await SessionCloud.accessToken();
  if(!token||!session||session!==owner())throw Error('Sign in to SessionTV first.');
  const {supabaseUrl,supabasePublishableKey}=SessionTVConfig;
  return fetch(supabaseUrl.replace(/\/$/,'')+path,{method,body,signal,headers:{
   Authorization:'Bearer '+token,apikey:supabasePublishableKey,...(type&&{'Content-Type':type}),...(method==='POST'&&type==='audio/mpeg'&&{'x-upsert':'true'})
  }});
 }
 const bucketPath=(user,file,read=false)=>'/storage/v1/object/'+(read?'authenticated/':'')+'study-podcasts/'+encodeURIComponent(user)+'/'+encodeURIComponent(file);
 function validFile(value){return typeof value==='string'&&/^[\da-f]{64}\.mp3$/.test(value);}
 async function renderPodcast(action,signal,script){
  const response=await request('/functions/v1/study-podcast',{method:'POST',type:'application/json',body:JSON.stringify({action,...(script&&{script})}),signal});
  if(action==='render'&&response.ok&&response.headers.get('content-type')?.startsWith('audio/mpeg'))return response.blob();
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw Error(data?.error||'Podcast rendering is unavailable.');
  if(action==='status'&&data?.configured===true)return;
  throw Error('Podcast rendering has not been connected.');
 }
 async function checkConnection(){
  const user=owner(),label=$('podcast-connection-status');
  if(!user||!label)return;
  label.textContent='Checking availability…';
  let result;
  try{await renderPodcast('status',AbortSignal.timeout(18000));result='Available';}
  catch{result='Renderer unavailable';}
  if(owner()===user)label.textContent=result;
 }
 const preferences=$('pref-panel-ai');
 if(preferences)new MutationObserver(()=>{if(!preferences.hidden)void checkConnection();}).observe(preferences,{attributes:true,attributeFilter:['hidden']});
 function setAudio(blob){
  clearAudio();audioUrl=URL.createObjectURL(blob);audio.src=audioUrl;audio.hidden=false;load.hidden=true;
 }
 load.onclick=async()=>{
  const record=episodeRecord(),user=owner(),version=epoch;
  if(!user||!validFile(record?.file)||load.disabled)return;
  load.disabled=true;status.textContent='Loading audio…';
  try{
   const response=await request(bucketPath(user,record.file,true),{signal:AbortSignal.timeout(25000)});
   if(!response.ok)throw Error('The saved audio could not be loaded.');
   const blob=await response.blob();
   if(owner()===user&&version===epoch){setAudio(blob);status.textContent='';}
  }catch(error){if(version===epoch)status.textContent=error.message;}
  finally{load.disabled=false;}
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  const source=input.value.trim(),user=owner(),key=scope,channel=task,version=epoch;
  if(!source||!user||run||T(current?.active)?.id!==channel?.id)return;
  const controller=new AbortController();
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(175000)]);
  run={controller};show();
  const display=message=>{if(version===epoch&&owner()===user)status.textContent=message;};
  try{
   display('Checking the audio renderer…');
   await renderPodcast('status',signal);
   if(owner()!==user||T(current?.active)?.id!==channel.id)throw Error('Return to the study chat and try again.');
   display('Writing the script with ChatGPT…');
   const script=await SessionStudyChats.podcastScript(channel,source,signal);
   if(owner()!==user)throw Error('The SessionTV account changed.');
   display('Rendering two voices…');
   const blob=await renderPodcast('render',signal,script);
   if(owner()!==user)throw Error('The SessionTV account changed.');
   const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
   const file=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')+'.mp3';
   const saved=await request(bucketPath(user,file),{method:'POST',body:blob,type:'audio/mpeg',signal});
   if(!saved.ok)throw Error('The podcast was rendered but could not be saved.');
   if(owner()!==user)return;
   store('sb.studyPodcasts',{...recall('sb.studyPodcasts'),[key]:{title:script.title,turns:script.turns,file}});
   if(scope===key){show();setAudio(blob);}
   display('Episode saved.');
  }catch(error){display(error.name==='TimeoutError'?'Podcast generation timed out. Try a shorter source.':error.message);}
  finally{run=null;show();}
 };
 addEventListener('sessiontv:auth',()=>{
  run?.controller.abort();
  task=null;scope=null;epoch++;drafts.clear();input.value='';status.textContent='';clearAudio();show();
 });
 globalThis.SessionStudyPodcasts=Object.freeze({mount,draft(next,source){
  mount(next);
  if(!input.value.trim())input.value=source;
  input.focus();
 }});
 show();
})();
