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
-- a network's budget: twenty a minute from one IPv4 /24 or IPv6 /64, whichever addresses in it they come from; the
-- next network along, and everyone else, are untouched
do $$begin
  for a in 1..4 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '192.0.2.' || a)::text, true);
    for n in 1..5 loop perform public.submit_hoop_score('world', 'NET', 20000 + a * 10 + n); end loop;
  end loop;
  perform set_config('request.headers', '{"cf-connecting-ip":"192.0.2.200"}', true);
  begin perform public.submit_hoop_score('world', 'HOP', 30000); raise exception 'Hopping within a /24 got round the limit'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
  perform set_config('request.headers', '{"cf-connecting-ip":"192.0.3.1"}', true);
  if public.submit_hoop_score('world', 'NXT', 30000) is null then raise exception 'The next network was stopped too'; end if;
  for a in 1..4 loop
    perform set_config('request.headers', json_build_object('cf-connecting-ip', '2001:db8:1:1::' || a)::text, true);
    for n in 1..5 loop perform public.submit_hoop_score('timed', 'SIX', n); end loop;
  end loop;
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:1:ffff::9"}', true);
  begin perform public.submit_hoop_score('timed', 'HOP', 3); raise exception 'Hopping within a /64 got round the limit'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:1:2::1"}', true);
  if public.submit_hoop_score('timed', 'NXT', 3) is null then raise exception 'The next /64 was stopped too'; end if;
end $$;
-- IPv6's second tier: forty a minute from one /48, however many /64s they hop between; another /48 is untouched
do $$begin
  for net in 3..4 loop
    for a in 1..4 loop
      perform set_config('request.headers', json_build_object('cf-connecting-ip', '2001:db8:5:' || net || '::' || a)::text, true);
      for n in 1..5 loop perform public.submit_hoop_score('moving', 'WID', n); end loop;
    end loop;
  end loop;
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:5:5::1"}', true);       -- 2001:db8:5::/48 has now sent 40
  begin perform public.submit_hoop_score('moving', 'HOP', 3); raise exception 'Hopping /64s within a /48 got round the limit'; exception when raise_exception then if sqlerrm <> 'Too many scores just now' then raise; end if; end;
  perform set_config('request.headers', '{"cf-connecting-ip":"2001:db8:6::1"}', true);
  if public.submit_hoop_score('moving', 'NXT', 3) is null then raise exception 'Another /48 was stopped too'; end if;
end $$;
-- the table keeps each board's top 50 and the last minute, nothing more
reset role;
insert into private.hoop_scores (mode, initials, value, source, network, wide, created_at)
  select 'world', 'OLD', 10000 + n * 100, 'old-' || n, 'old-' || n, 'old-' || n, now() - interval '2 hours' from generate_series(1, 80) n;
set local role anon;
select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.200"}', true);
do $$begin
  if public.submit_hoop_score('world', 'KEP', 12050) <> 21 then raise exception 'Rank wrong among the kept scores'; end if;
end $$;
reset role;
do $$declare old_kept bigint; worst integer;
begin
  select count(*), max(value) into old_kept, worst from private.hoop_scores where mode = 'world' and initials = 'OLD';
  if old_kept > 50 then raise exception 'Old scores beyond the top 50 were kept: %', old_kept; end if;
  if worst > 15000 then raise exception 'A worse old score was kept over a better one: %', worst; end if;
  if (select count(*) from private.hoop_scores where mode = 'world' and created_at > now() - interval '1 minute') < 20 then raise exception 'The last minute was pruned'; end if;
end $$;
set local role anon;
rollback;
