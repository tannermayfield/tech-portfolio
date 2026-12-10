begin;

alter table sessiontv_canvas.connection
 add column manual_request_id bigint,
 add column manual_requested_at timestamptz;

create function sessiontv_canvas.enqueue()
returns bigint language plpgsql security definer set search_path = '' as $$
declare cron_key text; endpoint text;
begin
 select decrypted_secret into cron_key from vault.decrypted_secrets where name='sessiontv_canvas_cron';
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='sessiontv_canvas_sync_url';
 if cron_key is null or endpoint is null then return null; end if;
 return net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','x-sessiontv-cron',cron_key),
  body:='{}'::jsonb,timeout_milliseconds:=140000);
end;
$$;
revoke all on function sessiontv_canvas.enqueue() from public,anon,authenticated,service_role;

create or replace function sessiontv_canvas.dispatch() returns void
language plpgsql security definer set search_path = '' as $$
begin
 if sessiontv_canvas.is_sync_time(now()) then perform sessiontv_canvas.enqueue(); end if;
end;
$$;

create function public.sessiontv_canvas_manual_sync(poll boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare connection sessiontv_canvas.connection%rowtype; response record; request_id bigint;
begin
 if poll then
  select * into connection from sessiontv_canvas.connection where owner_id=auth.uid();
  if not found then raise insufficient_privilege; end if;
  if connection.manual_request_id is null then return 'idle'; end if;
  select status_code, timed_out, content into response from net._http_response where id=connection.manual_request_id;
  if not found then
   if connection.manual_requested_at < now()-interval '150 seconds' then return 'failed'; end if;
   return 'queued';
  end if;
  if response.timed_out or response.content is null or response.status_code is null then return 'failed'; end if;
  begin
   return case response.content::jsonb->>'result'
    when 'success' then 'success' when 'skipped' then 'busy'
    when 'credential_missing' then 'credential_missing' when 'credential_rejected' then 'credential_rejected'
    else 'failed' end;
  exception when invalid_text_representation then return 'failed';
  end;
 end if;

 select * into connection from sessiontv_canvas.connection where owner_id=auth.uid() for update;
 if not found then raise insufficient_privilege; end if;
 if connection.manual_requested_at > now()-interval '150 seconds'
    and not exists(select 1 from net._http_response where id=connection.manual_request_id) then
  return 'queued';
 end if;
 if connection.lease_until > now() then return 'busy'; end if;
 request_id := sessiontv_canvas.enqueue();
 if request_id is null then return 'failed'; end if;
 update sessiontv_canvas.connection as target
 set manual_request_id=request_id,manual_requested_at=now() where target.owner_id=auth.uid();
 return 'queued';
end;
$$;
revoke all on function public.sessiontv_canvas_manual_sync(boolean) from public,anon,service_role;
grant execute on function public.sessiontv_canvas_manual_sync(boolean) to authenticated;

commit;
