/* Standalone private view. It uses the same SessionTV sign-in without loading the workspace. */
(async () => {
 const status=document.getElementById('summary-status');
 const output=document.getElementById('assignments');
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
  if(summary.unavailable?.length)append(output,'p','Canvas restricted some course details in this refresh.');
  for(const [key,label] of groups){
   const assignments=summary.assignments.filter(assignment=>assignment.priority===key);
   if(!assignments.length)continue;
   append(output,'h2',label);
   const list=append(output,'ul','');
   for(const assignment of assignments){
    const row=append(list,'li',assignment.course+' · ');
    let url;
    try{url=new URL(assignment.url);}catch{}
    if(url?.origin==='https://byu.instructure.com'&&!url.username&&!url.password){
     const link=append(row,'a',assignment.title);
     link.href=url.href;
    }else row.append(assignment.title);
    if(assignment.dueAt)row.append(' · '+format.format(new Date(assignment.dueAt)));
   }
  }
  if(!summary.assignments.length)append(output,'p','No missing, overdue, or upcoming work was reported.');
  if(summary.assignments.length===summary.limit)append(output,'p','This summary reached its assignment limit. Open SessionTV for the full list.');
 }catch{
  status.textContent='The academic summary could not be loaded.';
 }
})();
