/* GitHub account linking for signed-in SessionTV users. */
(()=>{
 const key='sessiontv.github.oauth',connect=$('cloud-github-connect'),link=$('cloud-github-link'),picker=$('cloud-github-picker');
 const project=$('cloud-github-project'),repo=$('cloud-github-repo'),panel=$('pref-panel-ai');
 let config,repositories=[],busy=false,returning=false;
 const status=text=>{$('cloud-setup-status').textContent=text};
 const user=()=>SessionWorkspace.mode==='private'?SessionCloud.user?.id:null;
 const encode=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
 async function send(body){
  const token=await SessionCloud.accessToken();
  if(!token)throw Error('Sign in to SessionTV first.');
  const {supabaseUrl,supabasePublishableKey}=SessionTVConfig;
  const response=await fetch(supabaseUrl.replace(/\/$/,'')+'/functions/v1/github-connect',{
   method:'POST',headers:{apikey:supabasePublishableKey,Authorization:'Bearer '+token,'Content-Type':'application/json'},
   body:JSON.stringify(body),signal:AbortSignal.timeout(25000),
  });
  const data=await response.json();if(!response.ok)throw Error(data.error||'GitHub setup is unavailable.');
  return data;
 }
 async function check(){
  if(!user()||busy||config)return;
  busy=true;
  try{
   const data=await send({action:'status'});
   if(data.configured&&new URL(data.redirect).origin===location.origin){
    config=data;connect.disabled=false;
    if(!returning)status('Choose the repositories to share with SessionTV, then connect GitHub.');
    const setup=document.createElement('a');setup.href='https://github.com/apps/'+encodeURIComponent(config.appSlug)+'/installations/new';
    setup.target='_blank';setup.rel='noopener noreferrer';setup.textContent='Manage GitHub repository access';
    connect.parentElement.after(setup);
   }else if(!returning)status('GitHub setup is unavailable.');
  }catch{if(!returning)status('GitHub availability could not be checked.');}finally{busy=false}
 }
 connect.onclick=async()=>{
  if(!config||!user())return;
  try{
   const verifier=encode(crypto.getRandomValues(new Uint8Array(32))),state=encode(crypto.getRandomValues(new Uint8Array(32)));
   const challenge=encode(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
   sessionStorage.setItem(key,JSON.stringify({verifier,state,user:user(),created:Date.now()}));
   const query=new URLSearchParams({client_id:config.clientId,state,redirect_uri:config.redirect,code_challenge_method:'S256',code_challenge:challenge});
   location.assign('https://github.com/login/oauth/authorize?'+query);
  }catch{status('GitHub sign-in could not start. Allow browser session storage and try again.')}
 };
 function showPicker(){
  project.replaceChildren(...SessionProjectChats.names().map(name=>new Option(name,name)));
  repo.replaceChildren(...repositories.map(item=>new Option(item.name,String(item.id))));
  picker.hidden=false;
  if(!project.options.length)status('Create a project in My Database before linking a repository.');
 }
 link.onclick=showPicker;
 picker.onsubmit=async event=>{
  event.preventDefault();
  const name=project.value,selected=repositories.find(item=>String(item.id)===repo.value),button=picker.querySelector('button');
  if(!user()||!selected||!SessionProjectChats.names().includes(name)||button.disabled)return;
  button.disabled=true;
  try{if(await projSave(name,{githubRepository:selected})){status(name+' is linked to '+selected.name+'. Open Codex Cloud from the project backlog.');picker.hidden=true}}
  finally{button.disabled=false}
 };
 new MutationObserver(()=>{if(!panel.hidden)void check()}).observe(panel,{attributes:true,attributeFilter:['hidden']});
 async function complete(){
  const url=new URL(location.href);
  if(url.searchParams.get('connect')!=='github')return;
  returning=true;
  const code=url.searchParams.get('code'),state=url.searchParams.get('state');
  for(const param of ['connect','code','state','error','error_description','error_uri'])url.searchParams.delete(param);
  history.replaceState(history.state,'',url);
  if(!user())return;
  SessionPreferences.open('ai');
  try{
   const pending=JSON.parse(sessionStorage.getItem(key)||'null');sessionStorage.removeItem(key);
   if(!pending||pending.user!==user()||pending.state!==state||!code||Date.now()-pending.created>600000)throw Error('GitHub sign-in expired or was canceled. Connect again.');
   const data=await send({action:'exchange',code,verifier:pending.verifier});
   if(!Array.isArray(data.repositories))throw Error('GitHub setup is unavailable.');
   repositories=data.repositories;link.disabled=!repositories.length;
   status(repositories.length?'Choose a repository from '+data.account+'.':'Choose repositories in GitHub, then connect again.');
   if(repositories.length)showPicker();
  }catch(error){status(error.message)}
 }
 void complete();
})();
