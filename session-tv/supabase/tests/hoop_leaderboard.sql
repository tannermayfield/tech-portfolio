-- The room's basketball leaderboards (migrations/20261212000001_hoop_leaderboard.sql). Everything rolls back.
begin;
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"1.1.1.1, 203.0.113.7"}', true);
do $$
declare r bigint;
begin
  begin perform 1 from private.hoop_scores; raise exception 'Score table exposed'; exception when insufficient_privilege then null; end;
  if public.submit_hoop_score('timed', 'tjm', 12) <> 1 then raise exception 'First score not first'; end if;
  if public.submit_hoop_score('timed', 'ABC', 20) <> 1 then raise exception 'Higher score not first'; end if;
  if public.submit_hoop_score('timed', 'XYZ', 12) <> 2 then raise exception 'Tie not placed after the better score'; end if;
  if public.submit_hoop_score('world', 'ABC', 61000) <> 1 then raise exception 'First time not first'; end if;
  if public.submit_hoop_score('world', 'DEF', 45000) <> 1 then raise exception 'Faster time not first'; end if;
  begin perform public.submit_hoop_score('timed', 'TOO', 7); raise exception 'Rate limit missed'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
end $$;
-- a made-up first x-forwarded-for entry is no way round the limit: the address is the one the platform saw
select set_config('request.headers', '{"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"9.9.9.9, 203.0.113.7"}', true);
do $$begin
  begin perform public.submit_hoop_score('timed', 'SPF', 7); raise exception 'Spoofed forwarded-for got round the limit'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
end $$;
select set_config('request.headers', '{"x-forwarded-for":"9.9.9.8, 203.0.113.9"}', true);   -- no Cloudflare header: the proxy's own last entry
do $$begin
  for n in 1..5 loop perform public.submit_hoop_score('moving', 'XFF', n); end loop;
  begin perform public.submit_hoop_score('moving', 'XFF', 9); raise exception 'Last forwarded-for entry not limited'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
end $$;
select set_config('request.headers', '{"x-forwarded-for":"9.9.9.7, 203.0.113.9"}', true);
do $$begin
  begin perform public.submit_hoop_score('moving', 'XFG', 9); raise exception 'A new first entry got round the limit'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
end $$;
select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.4"}', true);
do $$
begin
  begin perform public.submit_hoop_score('timed', 'AB', 5); raise exception 'Two initials accepted'; exception when raise_exception then if sqlerrm <> 'Pick three other letters' then raise; end if; end;
  begin perform public.submit_hoop_score('timed', 'A1C', 5); raise exception 'A digit accepted'; exception when raise_exception then if sqlerrm <> 'Pick three other letters' then raise; end if; end;
  begin perform public.submit_hoop_score('moving', 'ass', 5); raise exception 'Blocked initials accepted'; exception when raise_exception then if sqlerrm <> 'Pick three other letters' then raise; end if; end;
  begin perform public.submit_hoop_score('timed', 'ABC', 151); raise exception 'Impossible basket count accepted'; exception when raise_exception then if sqlerrm <> 'That score is out of range' then raise; end if; end;
  begin perform public.submit_hoop_score('world', 'ABC', 3000); raise exception 'Impossible time accepted'; exception when raise_exception then if sqlerrm <> 'That score is out of range' then raise; end if; end;
  begin perform public.submit_hoop_score('free', 'ABC', 3); raise exception 'Free shots accepted'; exception when raise_exception then if sqlerrm <> 'Unknown game' then raise; end if; end;
  if public.submit_hoop_score('moving', 'QRS', 10) <> 1 then raise exception 'Another address was rate limited'; end if;
end $$;
do $$
declare names text;
begin
  select string_agg(initials || ':' || value, ' ' order by rank) into names from public.hoop_leaderboard('timed', 10);
  if names <> 'ABC:20 TJM:12 XYZ:12' then raise exception 'Timed board wrong: %', names; end if;
  select string_agg(initials || ':' || value, ' ' order by rank) into names from public.hoop_leaderboard('world', 1);
  if names <> 'DEF:45000' then raise exception 'World board wrong or limit ignored: %', names; end if;
end $$;
-- the backstop: sixty scores on one board in a minute, from anywhere, and the next waits
reset role;
insert into private.hoop_scores (mode, initials, value, source) select 'world', 'BOT', 9000 + n, 'many-' || n from generate_series(1, 60) n;
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"192.0.2.55"}', true);
do $$begin
  begin perform public.submit_hoop_score('world', 'NEW', 30000); raise exception 'Board flood not stopped'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
  if public.submit_hoop_score('timed', 'NEW', 3) is null then raise exception 'Another board was stopped too'; end if;
end $$;
rollback;
