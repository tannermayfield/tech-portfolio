const MAX_SCRIPT=16000;
const MAX_AUDIO=10*1024*1024;

export function validScript(value){
 return typeof value?.title==='string'&&value.title.trim().length>0&&value.title.length<=120&&
  Array.isArray(value.turns)&&value.turns.length>=2&&value.turns.length<=20&&value.turns.length%2===0&&
  value.turns.every((turn,index)=>turn?.speaker===(index%2)+1&&
   typeof turn.text==='string'&&turn.text.trim().length>0&&turn.text.length<=1800)&&
  value.turns.reduce((total,turn)=>total+turn.text.length,0)<=8000;
}

export function createPodcastHandler({origin,supabaseUrl,supabaseKey,ownerId,rendererUrl,rendererToken,request=fetch}){
 let renderer;
 try{renderer=new URL(rendererUrl);if(renderer.protocol!=='https:'||renderer.username||renderer.password||renderer.search||renderer.hash)renderer=null}
 catch{renderer=null}
 return async function handle(req){
  const headers={'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
  const json=(status,data)=>Response.json(data,{status,headers});
  if(req.headers.get('origin')!==origin)return json(403,{error:'Origin not allowed.'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json(405,{error:'Method not allowed.'});
  const authorization=req.headers.get('authorization');
  if(!authorization?.startsWith('Bearer ')||!supabaseUrl||!supabaseKey)return json(401,{error:'Sign in to SessionTV first.'});
  try{
   const response=await request(supabaseUrl+'/auth/v1/user',{headers:{apikey:supabaseKey,authorization},signal:AbortSignal.timeout(7000),redirect:'error'});
   if(!response.ok)return json(401,{error:'Sign in to SessionTV first.'});
   const user=await response.json();
   if(!ownerId||user.id!==ownerId)return json(403,{error:'Podcast generation is unavailable for this account.'});
   const reader=req.body?.getReader();
   if(!reader)return json(400,{error:'Podcast request required.'});
   const input=new Uint8Array(MAX_SCRIPT);
   let length=0;
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(length+value.length>MAX_SCRIPT){await reader.cancel();return json(413,{error:'The podcast script is too long.'});}
    input.set(value,length);length+=value.length;
   }
   let body;
   try{body=JSON.parse(new TextDecoder().decode(input.subarray(0,length)))}catch{return json(400,{error:'Invalid podcast request.'})}
   if(body?.action!=='status'&&(body?.action!=='render'||!validScript(body.script)))return json(400,{error:'ChatGPT returned an invalid two-host script.'});
   if(!renderer||!rendererToken)return json(503,{error:'The hosted podcast renderer is not configured.'});
   const status=body.action==='status';
   const responseAudio=await request(new URL(status?'./status':'./render',renderer.href.replace(/\/?$/,'/')),{
    method:status?'GET':'POST',headers:{Authorization:'Bearer '+rendererToken,'Content-Type':'application/json'},
    body:status?undefined:JSON.stringify({turns:body.script.turns.map(({speaker,text})=>({speaker,text}))}),
    signal:AbortSignal.timeout(status?16000:105000),redirect:'error'
   });
   if(!responseAudio.ok)return json(responseAudio.status===429?429:503,{error:responseAudio.status===429?'The podcast renderer is busy. Try again in a moment.':'The hosted podcast renderer is unavailable.'});
   if(status)return json(200,{configured:true});
   const size=Number(responseAudio.headers.get('content-length'));
   if(!responseAudio.body||!responseAudio.headers.get('content-type')?.startsWith('audio/mpeg')||!size||size>MAX_AUDIO)return json(502,{error:'The renderer did not return a supported audio file.'});
   return new Response(responseAudio.body,{headers:{...headers,'Content-Type':'audio/mpeg','Content-Length':String(size)}});
  }catch{return json(503,{error:'The podcast service could not finish the request.'})}
 };
}
