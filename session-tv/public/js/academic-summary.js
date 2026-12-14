/* Standalone private view. It uses the same SessionTV sign-in without loading the workspace. */
(async () => {
 const status=document.getElementById('summary-status');
 const output=document.getElementById('assignments');
 const records=new URLSearchParams(location.search).get('view')==='records';
 const groups=[
  ['missing','Missing work'],['today','Due today'],
  ['next_seven_days','Next seven days'],['overdue','Other overdue work']
 ];
 const format=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short',timeZone:'America/Denver'});
 function append(parent,tag,content){
  const node=document.createElement(tag);
  node.textContent=content;
  parent.append(node);
  return node;
 }
 function canvasLink(parent,label,address){
  let url;
  try{url=new URL(address);}catch{}
  if(url?.origin==='https://byu.instructure.com'&&!url.username&&!url.password){
   append(parent,'a',label).href=url.href;
  }else parent.append(label);
 }
 function listLinks(parent,heading,links){
  if(!Array.isArray(links)||!links.length)return;
  append(parent,'h3',heading);
  const list=append(parent,'ul','');
  for(const item of links){
   const url=item.url||item;
   canvasLink(append(list,'li',''),item.title||url,url);
  }
 }
 function renderCourse(parent,{course,assignments}){
  canvasLink(append(parent,'p',''),'Open course in Canvas',course.url);
  if(course.announcements?.length){
   append(parent,'h3','Announcements');
   for(const item of course.announcements){
    const details=append(parent,'details','');
    append(details,'summary',item.title||'Canvas announcement');
    if(item.postedAt)append(details,'p',format.format(new Date(item.postedAt)));
    if(item.text)append(details,'p',item.text).className='canvas-text';
    canvasLink(append(details,'p',''),'Open announcement in Canvas',item.url);
    listLinks(details,'Related links',item.materials);
   }
  }
  listLinks(parent,'Course materials',course.materials);
  append(parent,'h3','Assignments');
  if(!assignments.length)append(parent,'p','No assignments were returned for this course.');
  for(const item of assignments){
   const details=append(parent,'details','');
   append(details,'summary',item.title);
   const status=item.submission?.submitted?'Submitted':item.submission?.missing?'Missing':'Not submitted';
   append(details,'p',status+(item.dueAt?' · Due '+format.format(new Date(item.dueAt)):''));
   if(item.publishedGrade){
    const {grade,score}=item.publishedGrade;
    const points=score===null?'':item.points==null?String(score):score+'/'+item.points+' points';
    const result=[grade&&grade!==String(score)?grade:null,points].filter(Boolean).join(' · ');
    if(result)append(details,'p','Grade '+result);
   }
   if(item.description)append(details,'p',item.description).className='canvas-text';
   if(item.feedback?.length){
    append(details,'h4','Feedback');
    const list=append(details,'ul','');
    for(const comment of item.feedback)append(list,'li',comment.text).className='canvas-text';
   }
   listLinks(details,'Related materials',item.materials);
   canvasLink(append(details,'p',''),'Open assignment in Canvas',item.url);
  }
 }
 async function renderRecords(cloud){
  const courses=await cloud.canvasAcademicRecords();
  if(!courses?.length){append(output,'p','No courses were returned for this account.');return;}
  for(const course of courses){
   const details=append(output,'details','');
   const label=course.code&&course.code!==course.name?course.code+' · '+course.name:course.name;
   append(details,'summary',label);
   const body=append(details,'div','');
   let loading=false,loaded=false;
   details.addEventListener('toggle',async()=>{
    if(!details.open||loading||loaded)return;
    loading=true;
    body.textContent='Loading course records…';
    try{
     const data=await cloud.canvasAcademicRecords(course.id);
     body.replaceChildren();
     if(data){renderCourse(body,data);loaded=true;}
     else append(body,'p','This course is no longer in the latest Canvas refresh.');
    }catch{body.textContent='Course records could not be loaded. Close and reopen this course to retry.';}
    finally{loading=false;}
   });
  }
 }
 try{
  const cloud=globalThis.SessionCloud;
  await cloud.ready;
  if(!cloud.user){
   status.textContent='Sign in to your private workspace in SessionTV, then return to this page.';
   return;
  }
  const summary=await cloud.canvasSummary();
  if(!summary){
   status.textContent='This account has no hosted Canvas connection.';
   return;
  }
  if(!summary.refreshedAt){
   status.textContent='Hosted Canvas has not refreshed successfully yet.';
   return;
  }
  status.textContent=(summary.stale?'Stale Canvas data. ':'')+
   'Last refreshed '+format.format(new Date(summary.refreshedAt))+' Mountain time.';
  const navigation=document.getElementById('academic-navigation');
  navigation.hidden=false;
  const link=append(navigation,'a',records?'Open assignment priorities':'Open all synced Canvas records');
  link.href=records?'academic-summary.html':'academic-summary.html?view=records';
  if(records){
   document.querySelector('h1').textContent='Canvas records';
   document.title='Canvas records · SessionTV';
  }
  if(summary.unavailable?.length)append(output,'p','Canvas restricted some course details in this refresh.');
  if(records){await renderRecords(cloud);return;}
  for(const [key,label] of groups){
   const assignments=summary.assignments.filter(assignment=>assignment.priority===key);
   if(!assignments.length)continue;
   append(output,'h2',label);
   const list=append(output,'ul','');
   for(const assignment of assignments){
    const row=append(list,'li',assignment.course+' · ');
    canvasLink(row,assignment.title,assignment.url);
    if(assignment.dueAt)row.append(' · '+format.format(new Date(assignment.dueAt)));
   }
  }
  if(!summary.assignments.length)append(output,'p','No missing, overdue, or upcoming work was reported.');
  if(summary.assignments.length===summary.limit)append(output,'p','This summary reached its assignment limit. Open SessionTV for the full list.');
 }catch{
  status.textContent='The academic summary could not be loaded.';
 }
})();
