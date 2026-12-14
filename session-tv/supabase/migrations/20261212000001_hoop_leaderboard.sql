-- The 3D room's basketball leaderboards (room/src/leaderboard.js): the most baskets in Timed and Moving (60 seconds
-- each), the fastest Around the world. Anyone may read the top of a board and add a score under three initials, and
-- only through the two functions below: the table itself is closed to the public API.
-- A browser game can always be fed a made-up score; these rules keep the board to what a person could play: scores in
-- range, clean initials, at most five scores a minute from one address, twenty from its network (an IPv4 /24 or an
-- IPv6 /64, so hopping addresses within one connection doesn't help) and, for IPv6, forty from its /48 (often a whole
-- subscriber's allocation), all kept only as hashes. Deliberately there is no budget shared by everyone: one caller
-- spending it would turn every real score away, which is worse than the flood it would stop. Instead the table keeps
-- only what the boards and limits need (each board's top 50, and the last minute), so no flood can grow it for long.
create schema if not exists private;

create table private.hoop_scores (
  id bigint generated always as identity primary key,
  mode text not null check (mode in ('timed', 'moving', 'world')),
  initials text not null check (initials ~ '^[A-Z]{3}$'),
  value integer not null,                     -- baskets, or milliseconds for 'world'
  source text not null,                       -- sha256 of the caller's address, for the rate limit only
  network text not null,                      -- sha256 of its /24 (IPv4) or /64 (IPv6), likewise
  wide text not null,                         -- sha256 of its /48 (IPv6; the /24 again for IPv4)
  created_at timestamptz not null default now(),
  check (case when mode = 'world' then value between 8000 and 3600000 else value between 1 and 150 end)
);
alter table private.hoop_scores enable row level security;
revoke all on private.hoop_scores from public, anon, authenticated;
create index hoop_scores_board on private.hoop_scores (mode, value, created_at);
create index hoop_scores_network on private.hoop_scores (network, created_at);
create index hoop_scores_wide on private.hoop_scores (wide, created_at);
create index hoop_scores_source on private.hoop_scores (source, created_at);

-- the top of one board, best first: most baskets, or least time; a tie goes to whoever got there first
create or replace function public.hoop_leaderboard(p_mode text, p_limit integer default 10)
returns table (rank bigint, initials text, value integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select row_number() over (order by case when p_mode = 'world' then s.value else -s.value end, s.created_at),
         s.initials, s.value, s.created_at
  from private.hoop_scores s
  where s.mode = p_mode
  order by case when p_mode = 'world' then s.value else -s.value end, s.created_at
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

-- add a score; returns its place on the board
create or replace function public.submit_hoop_score(p_mode text, p_initials text, p_value integer)
returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_initials text := upper(coalesce(p_initials, ''));
  v_headers json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  -- the caller's address as the platform's own proxies saw it: Cloudflare's cf-connecting-ip (it overwrites any the
  -- caller sends), else the last x-forwarded-for entry, the one the nearest proxy appended. The first entry is the
  -- caller's to write, so it is never trusted.
  v_address text := coalesce(nullif(trim(v_headers ->> 'cf-connecting-ip'), ''),
                             nullif(trim(regexp_replace(coalesce(v_headers ->> 'x-forwarded-for', ''), '^.*,', '')), ''), 'unknown');
  v_source text := encode(sha256(convert_to('hoop-leaderboard:' || trim(v_address), 'UTF8')), 'hex');
  v_network text;
  v_wide text;
  v_better bigint;
begin
  if p_mode is null or p_mode not in ('timed', 'moving', 'world') then raise exception 'Unknown game'; end if;
  if v_initials !~ '^[A-Z]{3}$' or v_initials = any (array['ASS','FUK','FUC','FCK','FKU','SHT','CUM','DIK','DIC','COK','KKK','NIG',
       'NGR','FAG','TIT','SEX','XXX','JIZ','VAG','HOE','NAZ','SUK','PUS','PIS','KYS','RAP','WTF','SUX','POO','PEE','ANL','CNT','KUM']) then
    raise exception 'Pick three other letters';
  end if;
  if p_value is null or (p_mode = 'world' and p_value not between 8000 and 3600000) or (p_mode <> 'world' and p_value not between 1 and 150) then
    raise exception 'That score is out of range';
  end if;
  begin
    v_network := network(set_masklen(v_address::inet, case when family(v_address::inet) = 4 then 24 else 64 end))::text;
    v_wide := network(set_masklen(v_address::inet, case when family(v_address::inet) = 4 then 24 else 48 end))::text;
  exception when others then v_network := v_address; v_wide := v_address;   -- not an address at all: its own group
  end;
  v_network := encode(sha256(convert_to('hoop-leaderboard-net:' || v_network, 'UTF8')), 'hex');
  v_wide := encode(sha256(convert_to('hoop-leaderboard-wide:' || v_wide, 'UTF8')), 'hex');
  -- one submission at a time per address and per network, so parallel requests can't all pass the count
  perform pg_advisory_xact_lock(hashtextextended('hoop:' || v_wide, 0));
  perform pg_advisory_xact_lock(hashtextextended('hoop:' || v_network, 0));
  perform pg_advisory_xact_lock(hashtextextended('hoop:' || v_source, 0));
  if (select count(*) from private.hoop_scores where source = v_source and created_at > now() - interval '1 minute') >= 5
     or (select count(*) from private.hoop_scores where network = v_network and created_at > now() - interval '1 minute') >= 20
     or (select count(*) from private.hoop_scores where wide = v_wide and created_at > now() - interval '1 minute') >= 40 then
    raise exception 'Too many scores just now';
  end if;
  insert into private.hoop_scores (mode, initials, value, source, network, wide) values (p_mode, v_initials, p_value, v_source, v_network, v_wide);
  select count(*) into v_better from private.hoop_scores s
    where s.mode = p_mode and (case when p_mode = 'world' then s.value < p_value else s.value > p_value end);
  -- keep only what is needed: this board's top 50 (all it ever shows) and the last minute (all the limits count)
  delete from private.hoop_scores d
    where d.mode = p_mode and d.created_at <= now() - interval '1 minute'
      and d.id not in (select k.id from private.hoop_scores k where k.mode = p_mode
                       order by case when p_mode = 'world' then k.value else -k.value end, k.created_at limit 50);
  return v_better + 1;
end;
$$;

revoke all on function public.hoop_leaderboard(text, integer) from public;
revoke all on function public.submit_hoop_score(text, text, integer) from public;
grant execute on function public.hoop_leaderboard(text, integer) to anon, authenticated;
grant execute on function public.submit_hoop_score(text, text, integer) to anon, authenticated;
