export function createGitHubConnect({origin,supabaseUrl,supabaseKey,clientId,clientSecret,appSlug,fetcher=fetch}){
 const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json'};
 const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
 const redirect=new URL('/session-tv/?connect=github',origin).href;
 const challengePattern=/^[\w-]{43}$/;
 const configured=!!(supabaseUrl&&supabaseKey&&clientId&&clientSecret&&/^[a-z0-9-]+$/.test(appSlug||''));
 async function request(url,options={}){
  const result=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!result.ok)throw Error('Provider request failed');
  return result.json();
 }
 return async req=>{
  if(req.headers.get('origin')!==origin)return json({error:'Origin not allowed.'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return json({error:'Use POST.'},405);
  if(!configured)return json({configured:false});
  const bearer=req.headers.get('authorization');
  if(!/^Bearer [\w.+/-]+$/i.test(bearer||''))return json({error:'Sign in to SessionTV first.'},401);
  try{
   const user=await request(supabaseUrl+'/auth/v1/user',{headers:{apikey:supabaseKey,Authorization:bearer}});
   if(!user.id||user.is_anonymous)return json({error:'Sign in to SessionTV first.'},401);
  }catch{return json({error:'Sign in to SessionTV first.'},401)}
  let body;
  try{body=await req.json()}catch{return json({error:'Invalid request.'},400)}
  if(body?.action==='status')return json({configured:true,clientId,appSlug,redirect});
  if(body?.action!=='exchange'||typeof body.code!=='string'||!/^[a-z0-9_-]{1,256}$/i.test(body.code)||typeof body.verifier!=='string'||!challengePattern.test(body.verifier))return json({error:'Invalid GitHub sign-in request.'},400);
  try{
   const auth=await request('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,code:body.code,code_verifier:body.verifier,redirect_uri:redirect})});
   if(typeof auth.access_token!=='string'||!auth.access_token)return json({error:'GitHub sign-in expired. Connect again.'},400);
   const apiHeaders={Authorization:'Bearer '+auth.access_token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2026-03-10'};
   const [account,data]=await Promise.all([
    request('https://api.github.com/user',{headers:apiHeaders}),
    request('https://api.github.com/user/installations?per_page=100',{headers:apiHeaders}),
   ]);
   const results=await Promise.all((data.installations||[]).slice(0,10).map(({id})=>request('https://api.github.com/user/installations/'+Number(id)+'/repositories?per_page=100',{headers:apiHeaders})));
   const repositories=[...new Map(results.flatMap(result=>result.repositories||[]).map(repo=>[repo.id,{id:repo.id,name:repo.full_name,branch:repo.default_branch}])).values()];
   return json({account:account.login,repositories});
  }catch{return json({error:'GitHub could not load your repositories. Try connecting again.'},502)}
 };
}
