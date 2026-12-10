import test from 'node:test';
import assert from 'node:assert/strict';
import {readCloudSnapshot} from '../supabase/functions/canvas-cloud/snapshot.mjs';
import {SCHOOL} from '../supabase/functions/canvas-cloud/reader.mjs';

const sampleToken='synthetic-only';
const signal=()=>AbortSignal.timeout(3000);
function canvas({denyModules=false, rejectAssignments=false, inconsistentList=false}={}){
 const calls=[];
 const fetch=async (address, options)=>{
  calls.push(address);
  const url=new URL(address);
  assert.equal(url.origin,SCHOOL);
  assert.equal(options.method,'GET');
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer '+sampleToken);
  switch(url.pathname){
   case '/api/v1/users/self/profile': return Response.json({id:7,name:'Sample student'});
   case '/api/v1/courses': return Response.json([{id:10,name:'Sample course',course_code:'SAMPLE'}]);
   case '/api/v1/courses/10/assignments':
    if(rejectAssignments)return new Response(null,{status:503});
    return Response.json([
     {id:11,name:'Missing assignment',description:'<p>Read &amp; write</p><a href="/courses/10/pages/guide?secret=x">Guide</a><script>drop()</script>',due_at:'2026-12-10T21:00:00Z',submission:{missing:true}},
     {id:12,name:'Published assignment',submission:{workflow_state:'graded',submitted_at:'2026-12-10T21:00:00Z'}},
     {id:13,name:'Unreleased assignment',submission:{workflow_state:'graded',submitted_at:'2026-12-10T21:00:00Z'}}
    ]);
   case '/api/v1/courses/10/students/submissions':
    assert.deepEqual(url.searchParams.getAll('student_ids[]'),['7']);
    return Response.json([
     {assignment_id:11,user_id:8,score:9,workflow_state:'graded',posted_at:'2026-12-11T00:00:00Z',submission_comments:[{comment:'Other student'}]},
     {assignment_id:12,user_id:7,score:10,grade:'A',workflow_state:'graded',posted_at:'2026-12-11T00:00:00Z',submission_comments:[{comment:'Good work'},{comment:'Unreleased feedback',hidden:true}]},
     {assignment_id:13,user_id:7,score:6,grade:'C',workflow_state:'graded',posted_at:null}
    ],inconsistentList?{headers:{Link:'<'+SCHOOL+'/api/v1/courses/10/students/submissions?student_ids%5B%5D=8&page=2>; rel="next"'}}:undefined);
   case '/api/v1/announcements':
    assert.deepEqual(url.searchParams.getAll('context_codes[]'),['course_10']);
    return Response.json([{id:22,title:'Sample announcement',message:'<p>Read chapter 2</p>'}]);
   case '/api/v1/courses/10/modules':
    if(denyModules)return new Response(null,{status:403});
    return Response.json([{id:25,items_count:1}]);
   case '/api/v1/courses/10/modules/25/items':
    return Response.json([{title:'Chapter two',html_url:SCHOOL+'/courses/10/modules/items/30?secret=x'}]);
   default: throw Error('Unexpected Canvas URL');
  }
 };
 return {fetch,calls};
}

test('cloud snapshot uses own account and published grades, ignores private comments, and preserves useful links',async()=>{
 const {fetch}=canvas();
 const snapshot=await readCloudSnapshot(sampleToken,signal(),fetch);
 assert.equal(snapshot.accountId,'7');
 assert.equal(snapshot.assignments.length,3);
 const [missing,graded,unreleased]=snapshot.assignments;
 assert.equal(missing.submission.missing,true);
 assert.equal(missing.publishedGrade,null);
 assert.equal(missing.description,'Read & write\nGuide');
 assert.deepEqual(missing.materials,[SCHOOL+'/courses/10/pages/guide']);
 assert.equal(graded.submission.submitted,true);
 assert.equal(graded.publishedGrade.score,10);
 assert.deepEqual(graded.feedback.map(comment=>comment.text),['Good work']);
 assert.equal(unreleased.publishedGrade,null);
 assert.equal(snapshot.courses[0].announcements[0].text,'Read chapter 2');
 assert.equal(snapshot.courses[0].materials[0].url,SCHOOL+'/courses/10/modules/items/30');
 assert.deepEqual(snapshot.unavailable,[]);
 assert.doesNotMatch(JSON.stringify(snapshot),/synthetic-only|Other student|Unreleased feedback|secret=x/);
});

test('optional denied fields are reported while primary failures and inconsistent pagination reject',async()=>{
 const denied=await readCloudSnapshot(sampleToken,signal(),canvas({denyModules:true}).fetch);
 assert.deepEqual(denied.unavailable,[{courseId:'10',field:'module links'}]);
 await assert.rejects(readCloudSnapshot(sampleToken,signal(),canvas({rejectAssignments:true}).fetch),/previous imported data was kept/);
 await assert.rejects(readCloudSnapshot(sampleToken,signal(),canvas({inconsistentList:true}).fetch),/changed its filters/);
});

test('the private academic summary view shows freshness and prioritizes assignments',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {JSDOM}=await import('jsdom');
 const html=await readFile(new URL('../public/academic-summary.html',import.meta.url),'utf8');
 const source=await readFile(new URL('../public/js/academic-summary.js',import.meta.url),'utf8');
 const {window}=new JSDOM(html,{runScripts:'outside-only'});
 try{
  let called=0;
  window.SessionCloud={ready:Promise.resolve(),user:null,canvasSummary:async()=>{
   called++;
   return {refreshedAt:'2026-12-09T13:30:00.000Z',stale:true,assignments:[
    {course:'SAMPLE',title:'Upcoming item',priority:'next_seven_days'},
    {course:'SAMPLE',title:'Missing item',priority:'missing',url:'https://byu.instructure.com/courses/10/assignments/11'},
    {course:'SAMPLE',title:'Today item',priority:'today'}
   ]};
  }};
  await window.eval(source);
  assert.match(window.document.querySelector('#summary-status').textContent,/Sign in/);
  assert.equal(called,0);
  window.SessionCloud.user={id:'sample-owner'};
  await window.eval(source);
  assert.match(window.document.querySelector('#summary-status').textContent,/Stale Canvas data/);
  assert.deepEqual([...window.document.querySelectorAll('h2')].map(node=>node.textContent),['Missing work','Due today','Next seven days']);
  assert.match(window.document.querySelector('#assignments a').href,/byu\.instructure\.com/);
 }finally{window.close();}
});

test('Canvas records load only the selected course and keep synced text inert',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {JSDOM}=await import('jsdom');
 const html=await readFile(new URL('../public/academic-summary.html',import.meta.url),'utf8');
 const source=await readFile(new URL('../public/js/academic-summary.js',import.meta.url),'utf8');
 const {window}=new JSDOM(html,{url:'https://session.test/academic-summary.html?view=records',runScripts:'outside-only'});
 try{
  const requested=[];
  window.SessionCloud={
   ready:Promise.resolve(),user:{id:'sample-owner'},
   canvasSummary:async()=>({refreshedAt:'2026-12-09T13:30:00.000Z',assignments:[]}),
   canvasAcademicRecords:async id=>{
    requested.push(id);
    if(!id)return [{id:'10',name:'Sample course',code:'SAMPLE'}];
    return {course:{announcements:[{title:'Sample announcement',text:'News'}],materials:[]},assignments:[
     {title:'Sample graded assignment',description:'<img src=x onerror=alert(1)>',publishedGrade:{grade:'A',score:10},
      points:10,submission:{submitted:true},feedback:[{text:'Sample feedback'}],url:'javascript:alert(1)'}
    ]};
   }
  };
  await window.eval(source);
  const output=window.document.querySelector('#assignments');
  assert.deepEqual(requested,[undefined]);
  assert.equal(window.document.querySelector('h1').textContent,'Canvas records');
  const course=output.querySelector('details');
  course.open=true;
  course.dispatchEvent(new window.Event('toggle'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(requested,[undefined,'10']);
  assert.match(output.textContent,/Grade A · 10\/10 points/);
  assert.match(output.textContent,/Sample announcement/);
  assert.match(output.textContent,/Sample feedback/);
  assert.equal(output.querySelector('img, a[href^="javascript:"]'),null);
 }finally{window.close();}
});
