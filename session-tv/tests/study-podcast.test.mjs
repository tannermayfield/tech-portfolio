import test from 'node:test';
import assert from 'node:assert/strict';
import {createPodcastHandler} from '../supabase/functions/study-podcast/handler.mjs';

const origin='https://example.com';
const script={title:'SQL joins',turns:[{speaker:1,text:'What does a left join return?'},{speaker:2,text:'Every row from the left table.'}]};
const request=(body,token='owner-token',site=origin)=>new Request(origin,{
 method:'POST',headers:{origin:site,authorization:'Bearer '+token},body:JSON.stringify(body)
});
function setup(){
 const upstream=[];
 const handler=createPodcastHandler({origin,supabaseUrl:'https://auth.example.com',supabaseKey:'public',ownerId:'owner',
  rendererUrl:'https://audio.example.com',rendererToken:'server-only',request:async(url,options)=>{
   if(String(url).includes('/auth/'))return Response.json({id:options.headers.authorization==='Bearer owner-token'?'owner':'someone-else'});
   upstream.push({url:String(url),options});
   return new Response(Uint8Array.of(1,2,3),{headers:{'content-type':'audio/mpeg','content-length':'3'}});
  }});
 return {handler,upstream};
}
test('podcast proxy blocks cross-origin, other users and non-alternating scripts',async()=>{
 const {handler,upstream}=setup();
 assert.equal((await handler(request({action:'status'},'owner-token','https://other.example'))).status,403);
 assert.equal((await handler(request({action:'status'},'different-user'))).status,403);
 assert.equal((await handler(request({action:'render',script:{title:'Invalid',turns:[script.turns[1],script.turns[0]]}}))).status,400);
 assert.equal(upstream.length,0);
});
test('a valid owner script reaches only the configured renderer and returns private audio',async()=>{
 const {handler,upstream}=setup();
 const result=await handler(request({action:'render',script}));
 assert.equal(result.status,200);
 assert.equal(result.headers.get('cache-control'),'no-store');
 assert.equal(upstream[0].url,'https://audio.example.com/render');
 assert.equal(upstream[0].options.headers.Authorization,'Bearer server-only');
 assert.deepEqual(JSON.parse(upstream[0].options.body),{turns:script.turns});
 assert.deepEqual([...new Uint8Array(await result.arrayBuffer())],[1,2,3]);
});
