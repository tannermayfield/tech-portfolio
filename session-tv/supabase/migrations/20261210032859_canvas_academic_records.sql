begin;

create function public.sessiontv_canvas_academic_records(course_id text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare data jsonb; course jsonb; assignments jsonb;
begin
 select snapshot into data from sessiontv_canvas.connection where owner_id=auth.uid();
 if data is null then return null; end if;

 if course_id is null then
  return (select coalesce(jsonb_agg(
   jsonb_build_object('id',c->'id','name',c->'name','code',c->'code')
   order by c->>'code', c->>'name', c->>'id'
  ),'[]'::jsonb) from jsonb_array_elements(data->'courses') c);
 end if;

 select c.value into course from jsonb_array_elements(data->'courses') c where c.value->>'id'=course_id;
 if course is null then return null; end if;
 select coalesce(jsonb_agg(a order by a->>'dueAt' nulls last, a->>'title', a->>'id'),'[]'::jsonb)
 into assignments from jsonb_array_elements(data->'assignments') a where a->>'courseId'=course_id;
 return jsonb_build_object('course',course,'assignments',assignments);
end;
$$;

revoke all on function public.sessiontv_canvas_academic_records(text) from public,anon,service_role;
grant execute on function public.sessiontv_canvas_academic_records(text) to authenticated;

commit;
