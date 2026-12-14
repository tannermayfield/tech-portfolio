import {SCHOOL, createCanvasReader, date, id, text} from './reader.mjs';

const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function decode(value){
 return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(whole,key)=>{
  if(key[0]!=='#')return entities[key.toLowerCase()]??whole;
  const number=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return number>0&&number<=0x10ffff&&!(number>=0xd800&&number<=0xdfff)?String.fromCodePoint(number):whole;
 });
}
export function plainText(html, limit=100000){
 const source=text(html,100000)
  .replace(/<!--[^]*?-->/g,'')
  .replace(/<(script|style|iframe|object)\b[^>]*>[^]*?<\/\1\s*>/gi,'')
  .replace(/<br\b[^>]*>|<\/(?:p|div|li|h[1-6]|blockquote|tr)\s*>/gi,'\n')
  .replace(/<[^<>]*>/g,'');
 return decode(source).replace(/\r/g,'').replace(/\n{3,}/g,'\n\n').trim().slice(0,limit);
}
function link(value,courseId){
 try{
  if(!value)return null;
  const parsed=new URL(value,SCHOOL);
  if(parsed.origin!==SCHOOL||parsed.username||parsed.password||
     !(parsed.pathname===`/courses/${courseId}`||parsed.pathname.startsWith(`/courses/${courseId}/`)))return null;
  return SCHOOL+parsed.pathname;
 }catch{return null;}
}
function instructionLinks(html,courseId){
 const links=new Set();
 for(const match of text(html,100000).matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
  const url=link(decode(match[1]??match[2]??match[3]),courseId);
  if(url)links.add(url);
  if(links.size===30)break;
 }
 return [...links];
}
function kind(assignment){
 const types=assignment.submissionTypes.map(type=>type.toLowerCase()),title=assignment.title;
 const exam=/\b(exam|midterm)s?\b/i.test(title)||(/\bfinals?\b/i.test(title)&&!/\b(projects?|labs?|papers?|reports?|presentations?)\b/i.test(title));
 if(assignment.isQuizAssignment||assignment.quizId||types.includes('online_quiz'))return exam?'exam':'quiz';
 if(assignment.discussionTopic||types.includes('discussion_topic'))return 'discussion';
 if(exam)return 'exam';
 return /\bquiz(?:zes)?\b/i.test(title)?'quiz':null;
}
export async function readCloudSnapshot(token, signal, fetchImpl=globalThis.fetch){
 const reader=createCanvasReader(fetchImpl);
 const {account,courses,assignments,budget}=await reader.snapshot(token,signal);
 const unavailable=[];
 async function optional(courseId,field,path){
  try{return await reader.pages(path,token,signal,budget);}
  catch(error){
   if(error.status!==403&&error.status!==404)throw error;
   unavailable.push({courseId,field});
   return [];
  }
 }
 async function enrich(course){
  const base=`/api/v1/courses/${course.id}`;
  const results=await Promise.all([
   optional(course.id,'published grades and feedback',`${base}/students/submissions?student_ids%5B%5D=${account.id}&include%5B%5D=submission_comments&per_page=100`),
   optional(course.id,'announcements',`/api/v1/announcements?context_codes%5B%5D=course_${course.id}&active_only=true&per_page=100`),
   optional(course.id,'module links',`${base}/modules?include%5B%5D=items&per_page=100`)
  ]);
  const [submissions,announcements,modules]=results;
  const own=new Map(submissions.filter(item=>id(item?.user_id)===account.id).map(item=>[id(item.assignment_id),item]));
  const courseAssignments=assignments.filter(item=>item.courseId===course.id).map(assignment=>{
   const submission=own.get(assignment.id);
   const publishedAt=date(submission?.posted_at);
   const graded=publishedAt&&submission?.workflow_state==='graded';
   const score=graded&&typeof submission.score==='number'&&Number.isFinite(submission.score)?submission.score:null;
   const grade=graded?text(submission.grade,80)||null:null;
   const feedback=Array.isArray(submission?.submission_comments)?submission.submission_comments
    .filter(comment=>!comment.hidden&&comment.published!==false&&comment.draft!==true&&comment.provisional!==true)
    .slice(0,50).map(comment=>({text:plainText(comment.comment,10000),createdAt:date(comment.created_at)})).filter(comment=>comment.text):[];
   return {...assignment,kind:kind(assignment),url:link(assignment.url,course.id),
    description:plainText(assignment.description),materials:instructionLinks(assignment.description,course.id),
    publishedGrade:graded?{grade,score,postedAt:publishedAt}:null,feedback};
  });
  const news=announcements.filter(item=>id(item?.id)&&(!item.context_code||item.context_code===`course_${course.id}`)&&item.published!==false)
   .slice(0,200).map(item=>({id:id(item.id),title:text(item.title,500),text:plainText(item.message,20000),
    postedAt:date(item.posted_at),url:link(item.html_url,course.id)??`${SCHOOL}/courses/${course.id}/discussion_topics/${id(item.id)}`,
    materials:instructionLinks(item.message,course.id)}));
  const materials=[];
  for(const module of modules.filter(module=>id(module?.id)&&module.published!==false)){
   const items=Array.isArray(module.items)&&(!Number.isInteger(module.items_count)||module.items.length>=module.items_count)?module.items:
    await optional(course.id,'module item links',`${base}/modules/${id(module.id)}/items?per_page=100`);
   for(const item of items){
    const url=link(item?.html_url,course.id);
    if(url&&item.published!==false)materials.push({title:text(item.title,500),url});
    if(materials.length>=300)break;
   }
   if(materials.length>=300)break;
  }
  return {course:{...course,url:link(course.url,course.id),announcements:news,materials},assignments:courseAssignments};
 }
 const enriched=[];
 for(let index=0;index<courses.length;index+=3)enriched.push(...await Promise.all(courses.slice(index,index+3).map(enrich)));
 return {accountId:account.id,courses:enriched.map(item=>item.course),assignments:enriched.flatMap(item=>item.assignments),
  unavailable:[...new Map(unavailable.map(item=>[item.courseId+':'+item.field,item])).values()]};
}
