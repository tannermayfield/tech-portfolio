begin;

create extension if not exists pg_cron;
create extension if not exists pg_net;

create schema sessiontv_canvas;
revoke all on schema sessiontv_canvas from public, anon, authenticated, service_role;

create table sessiontv_canvas.connection (
 singleton boolean primary key default true check (singleton),
 owner_id uuid unique not null references auth.users(id) on delete cascade,
 canvas_account text,
 lease uuid,
 lease_until timestamptz,
 last_success timestamptz,
 last_attempt timestamptz,
 last_result text,
 snapshot jsonb
);
alter table sessiontv_canvas.connection enable row level security;
revoke all on sessiontv_canvas.connection from public, anon, authenticated, service_role;

create function public.sessiontv_canvas_claim(cron_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare claim uuid := gen_random_uuid(); owner uuid;
begin
 if cron_key is null or not exists (
  select 1 from vault.decrypted_secrets where name = 'sessiontv_canvas_cron' and decrypted_secret = cron_key
 ) then return null; end if;
 update sessiontv_canvas.connection
 set lease = claim, lease_until = now() + interval '3 minutes', last_attempt = now(), last_result = 'running'
 where singleton and (lease_until is null or lease_until <= now())
 returning owner_id into owner;
 if owner is null then return jsonb_build_object('skipped',true); end if;
 return jsonb_build_object('lease',claim);
end;
$$;

create function public.sessiontv_canvas_finish(claim uuid, data jsonb, result text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
 connection sessiontv_canvas.connection%rowtype;
 account_id text := data->>'accountId';
 known_account text;
 classes jsonb;
 mapping jsonb;
 excluded_courses jsonb;
 item jsonb;
 class_id text;
 class_name text;
 course_uuid uuid;
 task_due timestamptz;
 task_patch jsonb;
begin
 select * into connection from sessiontv_canvas.connection where lease = claim and lease_until > now();
 if not found then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(connection.owner_id::text,0));
 select * into connection from sessiontv_canvas.connection where lease = claim and lease_until > clock_timestamp() for update;
 if not found then return false; end if;

 if data is null then
  update sessiontv_canvas.connection set lease=null, lease_until=null, last_result=result where singleton;
  return true;
 end if;

 select value::jsonb #>> '{}' into known_account from public.stv_preferences
 where user_id=connection.owner_id and key='sb.canvasAccount';
 if account_id is null or account_id !~ '^[1-9][0-9]{0,19}$'
    or coalesce(connection.canvas_account,known_account,account_id) <> account_id
    or coalesce(known_account,account_id) <> account_id then
  update sessiontv_canvas.connection set lease=null, lease_until=null, last_result='account_mismatch' where singleton;
  return false;
 end if;

 select value::jsonb into classes from public.stv_preferences where user_id=connection.owner_id and key='sb.classes';
 select value::jsonb into mapping from public.stv_preferences where user_id=connection.owner_id and key='sb.canvasCourses';
 select value::jsonb into excluded_courses from public.stv_preferences where user_id=connection.owner_id and key='sb.canvasExcludedCourses';
 classes := coalesce(nullif(classes,'null'::jsonb),'{}'::jsonb);
 mapping := coalesce(nullif(mapping,'null'::jsonb),'{}'::jsonb);
 excluded_courses := coalesce(nullif(excluded_courses,'null'::jsonb),'[]'::jsonb);

 for item in select value from jsonb_array_elements(data->'courses') loop
  class_id := item->>'id';
  if excluded_courses ? class_id then continue; end if;
  class_name := mapping->>class_id;
  if class_name is null then
   class_name := coalesce(nullif(btrim(regexp_replace(
    case when item->>'code' not in ('',item->>'name') then (item->>'code') || ' — ' else '' end || (item->>'name'),
    '[[:space:]]+',' ','g'
   )),''),'Canvas ' || class_id);
   if exists (select 1 from jsonb_each(classes) e where lower(btrim(regexp_replace(e.key,'[[:space:]]+',' ','g')))=lower(class_name)
     and e.value->>'canvasId' is distinct from class_id)
     or exists (select 1 from public.stv_courses c where c.user_id=connection.owner_id
       and lower(btrim(regexp_replace(c.name,'[[:space:]]+',' ','g')))=lower(class_name) and not (classes->c.name @> jsonb_build_object('canvasId',class_id)) is true) then
    class_name := class_name || ' (Canvas ' || class_id || ')';
   end if;
   mapping := mapping || jsonb_build_object(class_id,class_name);
  end if;
  classes := classes || jsonb_build_object(class_name,
    jsonb_build_object('code',item->'code','name',item->'name') || coalesce(classes->class_name,'{}'::jsonb) ||
    jsonb_build_object('canvasId',class_id,'url',item->'url',
      'canvasDetails',jsonb_build_object('announcements',item->'announcements','materials',item->'materials')));
 end loop;

 for item in select value from jsonb_array_elements(data->'assignments') loop
  class_id := item->>'courseId';
  class_name := mapping->>class_id;
  if class_name is null or excluded_courses ? class_id then continue; end if;
  select id into course_uuid from public.stv_courses where user_id=connection.owner_id
   and lower(btrim(regexp_replace(name,'[[:space:]]+',' ','g')))=lower(btrim(regexp_replace(class_name,'[[:space:]]+',' ','g')))
   order by (name=class_name) desc, created_at, id limit 1;
  if course_uuid is null then
   insert into public.stv_courses(user_id,name) values(connection.owner_id,class_name)
   on conflict (user_id,name) do update set name=public.stv_courses.name returning id into course_uuid;
  end if;
  task_due := (item->>'dueAt')::timestamptz;
  task_patch := jsonb_build_object(
   'track','class','title',item->'title','description',item->'description','course',class_name,'points',item->'points',
   'due',coalesce(to_char(task_due at time zone 'America/Denver','YYYY-MM-DD'),''),
   'dueTime',coalesce(to_char(task_due at time zone 'America/Denver','HH24:MI'),''),
   'canvasDetails',jsonb_build_object('publishedGrade',item->'publishedGrade','feedback',item->'feedback','materials',item->'materials'),
   'canvas',jsonb_build_object('courseId',class_id,'assignmentId',item->>'id','accountId',account_id,'url',item->'url','dueAt',item->'dueAt') || (item->'submission')
  );
  insert into public.stv_tasks(user_id,legacy_id,course_id,payload)
  values(connection.owner_id,'canvas-' || class_id || '-' || (item->>'id'),course_uuid,
    task_patch || jsonb_build_object('status','todo','kind',item->'kind'))
  on conflict(user_id,legacy_id) do update
  set course_id=excluded.course_id, payload=public.stv_tasks.payload || task_patch, updated_at=clock_timestamp()
  where public.stv_tasks.course_id is distinct from excluded.course_id
     or public.stv_tasks.payload is distinct from public.stv_tasks.payload || task_patch;
 end loop;

 insert into public.stv_preferences(user_id,key,value)
 select connection.owner_id, key, value::text from jsonb_each(jsonb_build_object(
  'sb.classes',classes,'sb.canvasCourses',mapping,'sb.canvasAccount',account_id,
  'sb.canvasAvailableCourses',(select coalesce(jsonb_agg(value->'id'),'[]'::jsonb) from jsonb_array_elements(data->'courses')),
  'sb.canvasLastSync',now()
 ))
 on conflict(user_id,key) do update set value=excluded.value, updated_at=clock_timestamp()
 where public.stv_preferences.value is distinct from excluded.value;

 update sessiontv_canvas.connection
 set canvas_account=account_id, snapshot=data, last_success=now(), last_result='success', lease=null, lease_until=null
 where singleton;
 return true;
end;
$$;

create function public.sessiontv_canvas_summary()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare connection sessiontv_canvas.connection%rowtype; summary jsonb;
 local_day date := (now() at time zone 'America/Denver')::date;
begin
 select * into connection from sessiontv_canvas.connection where owner_id=auth.uid();
 if not found then return null; end if;
 if connection.last_success is null then
  return jsonb_build_object('refreshedAt',null,'stale',true,'lastResult',connection.last_result);
 end if;

 select coalesce(jsonb_agg(record order by priority_order, due_at nulls last, record->>'title'),'[]'::jsonb) into summary from (
  select due_at, case when a->'submission'->>'missing'='true' then 0 when local_due=local_day then 1
    when local_due>local_day then 2 else 3 end as priority_order, jsonb_build_object('id','canvas-' || (a->>'courseId') || '-' || (a->>'id'),
   'course',coalesce(nullif(c->>'code',''),c->>'name'),'title',a->'title','dueAt',a->'dueAt','url',a->'url',
   'missing',a->'submission'->'missing','submitted',a->'submission'->'submitted',
   'priority',case when a->'submission'->>'missing'='true' then 'missing'
    when local_due < local_day then 'overdue' when local_due = local_day then 'today' else 'next_seven_days' end
  ) as record
  from jsonb_array_elements(connection.snapshot->'assignments') a
  join jsonb_array_elements(connection.snapshot->'courses') c on c->>'id'=a->>'courseId'
  cross join lateral (select (a->>'dueAt')::timestamptz due_at) d
  cross join lateral (select (due_at at time zone 'America/Denver')::date local_due) l
  where a->'submission'->>'missing'='true'
    or (a->'submission'->>'submitted'<>'true' and local_due <= local_day + 7)
  order by priority_order, due_at nulls last, a->>'id'
  limit 150
 ) entries;
 return jsonb_build_object('refreshedAt',connection.last_success,
  'stale', (connection.last_success at time zone 'America/Denver')::date < local_day,
  'lastResult',connection.last_result,'timeZone','America/Denver','assignments',summary,
  'unavailable',connection.snapshot->'unavailable','limit',150);
end;
$$;

revoke all on function public.sessiontv_canvas_claim(text), public.sessiontv_canvas_finish(uuid,jsonb,text)
 from public, anon, authenticated;
grant execute on function public.sessiontv_canvas_claim(text), public.sessiontv_canvas_finish(uuid,jsonb,text) to service_role;
revoke all on function public.sessiontv_canvas_summary() from public, anon, service_role;
grant execute on function public.sessiontv_canvas_summary() to authenticated;

create function sessiontv_canvas.is_sync_time(at_time timestamptz)
returns boolean language sql stable set search_path = '' as $$
 select (at_time at time zone 'America/Denver')::time >= time '06:30'
    and (at_time at time zone 'America/Denver')::time < time '06:31';
$$;

create function sessiontv_canvas.dispatch() returns void
language plpgsql security definer set search_path = '' as $$
declare cron_key text; endpoint text;
begin
 if not sessiontv_canvas.is_sync_time(now()) then return; end if;
 select decrypted_secret into cron_key from vault.decrypted_secrets where name='sessiontv_canvas_cron';
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='sessiontv_canvas_sync_url';
 if cron_key is null or endpoint is null then return; end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-sessiontv-cron',cron_key),
  body:='{}'::jsonb,timeout_milliseconds:=140000);
end;
$$;
revoke all on function sessiontv_canvas.dispatch() from public,anon,authenticated,service_role;

do $$ begin
 if not exists (select 1 from vault.secrets where name='sessiontv_canvas_cron') then
  perform vault.create_secret(replace(gen_random_uuid()::text,'-','') || replace(gen_random_uuid()::text,'-',''),'sessiontv_canvas_cron');
 end if;
end $$;
select cron.schedule('sessiontv-canvas-daily','30 12,13 * * *','select sessiontv_canvas.dispatch()');
commit;
