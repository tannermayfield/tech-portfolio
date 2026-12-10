import {mkdir,readFile,writeFile,rename,unlink,chmod} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
import {createCanvasReader,SCHOOL} from '../supabase/functions/canvas-cloud/reader.mjs';
const fail=(status,message)=>Object.assign(new Error(message),{status});
// This connector only reads BYU Canvas; access tokens remain in protected local storage.
export function canvasService({home,fetchImpl=globalThis.fetch}={}){
 if(!home)throw new Error('A local Canvas storage directory is required.');
 const reader=createCanvasReader(fetchImpl),profile=async (...args)=>{try{return await reader.profile(...args)}catch(error){if(error.status===403)error.status=424;throw error}};
 const directory=join(home,'canvas'),filename=join(directory,'connection.json');
 let queue=Promise.resolve(),generation=0,controller=null,lastError=null;
 const serial=fn=>{const work=queue.catch(()=>{}).then(fn);queue=work;return work;};
 async function secure(path,isDirectory=false){
  if(process.platform==='win32'){
   const {stdout}=await exec('whoami.exe',[],{windowsHide:true,timeout:10000});const owner=stdout.trim();
   if(!owner||/[\r\n]/.test(owner))throw new Error();
   await exec('icacls.exe',[path,'/inheritance:r','/grant:r',`${owner}:${isDirectory?'(OI)(CI)':''}F`],{windowsHide:true,timeout:10000});
  }else await chmod(path,isDirectory?0o700:0o600);
 }
 async function read(){try{return JSON.parse(await readFile(filename,'utf8'));}catch(error){if(error.code==='ENOENT')return {};throw fail(503,'Local Canvas settings could not be read.');}}
 async function save(record,version){
  let temporary;
  try{
   await mkdir(directory,{recursive:true,mode:0o700});await secure(directory,true);
   temporary=join(directory,`.${randomUUID()}.tmp`);await writeFile(temporary,JSON.stringify(record),{flag:'wx',mode:0o600});await secure(temporary);
   if(version!==generation)throw fail(499,'Canvas request canceled.');
   await rename(temporary,filename);
  }catch(error){throw error.status?error:fail(503,'Could not securely save local Canvas settings.');}
  finally{if(temporary)await unlink(temporary).catch(()=>{});}
 }
 async function requestScope(fn){controller=new AbortController();const current=controller,timer=setTimeout(()=>current.abort(),120000);timer.unref?.();try{return await fn(current.signal);}finally{clearTimeout(timer);if(controller===current)controller=null;}}
 function view(record,connected=!!record.token){return {connected,schoolUrl:SCHOOL,account:record.account||null,lastSync:record.lastSync||null,...(lastError?{error:lastError}:{})};}
 function status(){return serial(async()=>{
  const record=await read();if(!record.token)return view(record,false);
  try{return await requestScope(async signal=>{const account=await profile(record.token,signal);lastError=null;return view({...record,account},true);});}
  catch(error){lastError=error.message;return view(record,false);}
 });}
 function connect({token}={}){
  const version=generation;
  return serial(async()=>{
   if(typeof token!=='string'||token.trim().length<10||token.trim().length>4096||/\s/.test(token.trim()))throw fail(400,'Paste your Canvas access token.');
   token=token.trim();
   return requestScope(async signal=>{
    try{const account=await profile(token,signal);if(version!==generation)throw fail(499,'Canvas request canceled.');await save({token,account,validatedAt:new Date().toISOString(),lastSync:null},version);lastError=null;return view({token,account},true);}
    catch(error){lastError=error.message;throw error;}
   });
  });
 }
 function snapshot(){
  const version=generation;
  return serial(async()=>{
   const record=await read();if(!record.token)throw fail(424,'Connect your BYU Canvas token before syncing.');
   return requestScope(async signal=>{
    try{
     const {account,courses,assignments}=await reader.snapshot(record.token,signal);
     if(version!==generation)throw fail(499,'Canvas request canceled.');const syncedAt=new Date().toISOString();await save({...record,account,lastSync:syncedAt},version);lastError=null;return {account,courses,assignments,syncedAt};
    }catch(error){lastError=error.message;throw error;}
   });
  });
 }
 function disconnect(){++generation;controller?.abort();return serial(async()=>{try{await unlink(filename);}catch(error){if(error.code!=='ENOENT')throw fail(503,'Could not remove the local Canvas connection.');}lastError=null;return {connected:false,schoolUrl:SCHOOL,account:null,lastSync:null};});}
 function close(){++generation;controller?.abort();}
 return {status,connect,snapshot,disconnect,close};
}
