import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGitHubConnect} from '../supabase/functions/github-connect/handler.mjs';

const origin='https://session.example';
const setup={origin,supabaseUrl:'https://demo.supabase.co',supabaseKey:'public',clientId:'public-id',clientSecret:'private-secret',appSlug:'session-example'};
const post=(body,authorization='Bearer signed-in')=>new Request(origin,{method:'POST',headers:{origin,authorization},body:JSON.stringify(body)});
const exchange={action:'exchange',verifier:'a'.repeat(43),code:'one-use-code'};

test('unconfigured GitHub linking fails closed and invalid sessions never reach GitHub',async()=>{
 const disabled=createGitHubConnect({origin});
 assert.deepEqual(await (await disabled(post({action:'status'}))).json(),{configured:false});
 const handler=createGitHubConnect({...setup,fetcher:async url=>{
  assert.equal(url,setup.supabaseUrl+'/auth/v1/user');
  return Response.json({}, {status:401});
 }});
 assert.equal((await handler(post(exchange))).status,401);
});

test('GitHub exchange returns repo metadata without sending provider credentials to the browser',async()=>{
 const handler=createGitHubConnect({...setup,fetcher:async(url,options)=>{
  if(url.includes('/auth/v1/user'))return Response.json({id:'owner'});
  if(url.includes('/access_token')){
   assert.equal(options.body.get('code_verifier'),exchange.verifier);
   assert.equal(options.body.get('client_secret'),setup.clientSecret);
   assert.equal(options.body.get('redirect_uri'),origin+'/session-tv/?connect=github');
   return Response.json({access_token:'provider-token',refresh_token:'refresh-token'});
  }
  assert.equal(options.headers.Authorization,'Bearer provider-token');
  if(url.endsWith('/user'))return Response.json({login:'example'});
  if(url.includes('/repositories'))return Response.json({repositories:[{id:42,full_name:'example/project',default_branch:'main',private:true}]});
  return Response.json({installations:[{id:3}]});
 }});
 assert.deepEqual(await (await handler(post(exchange))).json(),{account:'example',repositories:[{id:42,name:'example/project',branch:'main'}]});
});
