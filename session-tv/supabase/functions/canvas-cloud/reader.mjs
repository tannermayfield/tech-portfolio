export const SCHOOL='https://byu.instructure.com';
const fail=(status,message)=>Object.assign(new Error(message),{status});
export const id=value=>(typeof value==='number'&&Number.isSafeInteger(value)&&value>0)||(typeof value==='string'&&/^[1-9]\d{0,19}$/.test(value))?String(value):null;
export const text=(value,length=1000)=>typeof value==='string'?value.slice(0,length):'';
export const date=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;
export function safeUrl(value,fallback){try{const url=new URL(value);if(url.origin===SCHOOL&&!url.username&&!url.password)return url.href;}catch{}return fallback;}
function apiUrl(value){
 let url;try{url=new URL(value,SCHOOL);}catch{throw fail(502,'Canvas returned an invalid pagination link.');}
 if(url.origin!==SCHOOL||url.username||url.password||url.hash||!url.pathname.startsWith('/api/v1/')||[...url.searchParams.keys()].some(key=>/token|authorization/i.test(key)))throw fail(502,'Canvas returned an unsafe pagination link. Sync was stopped.');
 return url.href;
}
export function createCanvasReader(fetchImpl=globalThis.fetch){
 async function get(address,token,signal){
  const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(20000)]);
  let response;try{response=await fetchImpl(apiUrl(address),{method:'GET',headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:requestSignal});}
  catch{if(signal.aborted)throw fail(499,'Canvas request canceled or timed out.');throw fail(503,'BYU Canvas could not be reached. Try again later.');}
  if(response.status===401)throw fail(424,'Your Canvas token expired or was revoked. Create a new token and reconnect.');
  if(response.status===403)throw fail(403,'Canvas denied access. Check that your token can read your profile, courses, and assignments.');
  if(response.status===404)throw fail(404,'Canvas did not make this resource available.');
  if(response.status===429)throw fail(429,'Canvas is limiting requests. Wait a few minutes before syncing again.');
  if(response.status>=300&&response.status<400)throw fail(502,'Canvas redirected the request. Sync was stopped to protect your token.');
  if(!response.ok)throw fail(502,'Canvas could not complete this sync. Your previous imported data was kept.');
  if(response.url&&new URL(response.url).origin!==SCHOOL)throw fail(502,'Canvas returned an unexpected response location.');
  let body;try{
   if(Number(response.headers.get('content-length'))>8000000)throw new Error();
   // Bound the decoded body even when the upstream omits Content-Length.
   const reader=response.body?.getReader();let result='';
   if(reader){const decoder=new TextDecoder();let size=0;try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8000000)throw new Error();result+=decoder.decode(value,{stream:true});}result+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}body=JSON.parse(result);}
   else body=await response.json();
  }catch{throw fail(502,'Canvas returned an invalid or oversized response.');}
  return {body,link:response.headers.get('link')};
 }
 async function pages(address,token,signal,budget){
  const items=[],seen=new Set();let next=apiUrl(address);
  while(next){
   if(seen.has(next)||seen.size>=40||++budget.pages>150)throw fail(502,'Canvas pagination exceeded the supported sync limit. No data was imported.');seen.add(next);
   const {body,link}=await get(next,token,signal);if(!Array.isArray(body)||body.length>1000)throw fail(502,'Canvas returned an invalid list.');
   items.push(...body);if(items.length>10000)throw fail(502,'Canvas returned too many records for one sync.');
   next=null;
   if(link){for(const part of link.split(/,(?=\s*<)/)){const match=part.match(/^\s*<([^>]+)>\s*;.*\brel\s*=\s*"?([^";]+)"?/i);if(match&&match[2].trim().split(/\s+/).includes('next')){if(next)throw fail(502,'Canvas returned ambiguous pagination.');const candidate=new URL(apiUrl(match[1])),first=new URL(apiUrl(address));for(const key of candidate.searchParams.keys()){if(!first.searchParams.has(key)&&!['page','per_page','cursor'].includes(key))throw fail(502,'Canvas pagination added an unsupported parameter.');}if(candidate.pathname!==first.pathname)throw fail(502,'Canvas pagination changed the endpoint.');for(const key of new Set(first.searchParams.keys())){const original=first.searchParams.getAll(key);if(!candidate.searchParams.has(key)){for(const value of original)candidate.searchParams.append(key,value);}else if(key!=='per_page'&&JSON.stringify(candidate.searchParams.getAll(key))!==JSON.stringify(original))throw fail(502,'Canvas pagination changed its filters.');}next=candidate.href;}}}
  }
  return items;
 }
 async function profile(token,signal){
  const {body}=await get('/api/v1/users/self/profile',token,signal),accountId=id(body?.id);
  if(!accountId||typeof body.name!=='string')throw fail(502,'Canvas returned an invalid account profile.');
  return {id:accountId,name:text(body.name,300)};
 }
 async function snapshot(token,signal){
     const account=await profile(token,signal),budget={pages:0};
     const sourceCourses=await pages('/api/v1/courses?enrollment_type=student&enrollment_state=active&per_page=100',token,signal,budget);
     const courses=[],assignments=[],knownCourses=new Set(),knownAssignments=new Set();
     for(const course of sourceCourses){
      const courseId=id(course?.id);if(!courseId||typeof course.name!=='string')throw fail(502,'Canvas returned an invalid course.');if(knownCourses.has(courseId))continue;knownCourses.add(courseId);
      if(courses.length>=100)throw fail(502,'Canvas returned too many courses for one sync.');
      courses.push({id:courseId,name:text(course.name,1000),code:text(course.course_code,300),url:safeUrl(course.html_url,`${SCHOOL}/courses/${courseId}`)});
      const sourceAssignments=await pages(`/api/v1/courses/${courseId}/assignments?include%5B%5D=submission&per_page=100`,token,signal,budget);
      for(const assignment of sourceAssignments){
       const assignmentId=id(assignment?.id);if(!assignmentId||typeof assignment.name!=='string')throw fail(502,'Canvas returned an invalid assignment.');
       if(assignment.course_id!==undefined&&String(assignment.course_id)!==courseId)throw fail(502,'Canvas returned an assignment for the wrong course.');
       const unique=courseId+':'+assignmentId;if(knownAssignments.has(unique))continue;knownAssignments.add(unique);if(assignments.length>=10000)throw fail(502,'Canvas returned too many assignments for one sync.');
       const submission=assignment.submission||{},submittedAt=date(submission.submitted_at),workflowState=text(submission.workflow_state,100)||'unsubmitted';
       const submitted=!!submittedAt||['submitted','graded','pending_review'].includes(workflowState);
       assignments.push({id:assignmentId,courseId,title:text(assignment.name,2000),submissionTypes:Array.isArray(assignment.submission_types)?assignment.submission_types.filter(type=>typeof type==='string').slice(0,10).map(type=>text(type,50)):[],isQuizAssignment:assignment.is_quiz_assignment===true,quizId:id(assignment.quiz_id)||null,discussionTopic:!!assignment.discussion_topic,description:text(assignment.description,100000),dueAt:date(submission.cached_due_date)||date(assignment.due_at),points:typeof assignment.points_possible==='number'&&Number.isFinite(assignment.points_possible)?assignment.points_possible:null,url:safeUrl(assignment.html_url,`${SCHOOL}/courses/${courseId}/assignments/${assignmentId}`),submission:{submitted,missing:!submitted&&submission.missing===true,submittedAt,workflowState}});
      }
     }
     return {account,courses,assignments,budget};
 }
 return {profile,pages,snapshot};
}
