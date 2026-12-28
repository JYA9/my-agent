begin;
create table if not exists public.nalssi_state(id int primary key check(id=1), settings jsonb not null);
create table if not exists public.nalssi_choices(id uuid primary key, chosen_at timestamptz not null default now(), record jsonb not null);
create table if not exists public.nalssi_devices(id text primary key, subscription jsonb not null);
create table if not exists public.nalssi_daily(day date primary key, result jsonb not null);
create table if not exists public.nalssi_claims(k text primary key, token uuid not null, until_at timestamptz not null, done boolean not null default false);
create table if not exists public.nalssi_weather(city text primary key, entry jsonb not null);
do $$ declare t text; begin foreach t in array array['nalssi_state','nalssi_choices','nalssi_devices','nalssi_daily','nalssi_claims','nalssi_weather'] loop
execute format('alter table public.%I enable row level security',t);
execute format('revoke all on public.%I from anon, authenticated, public',t);
execute format('grant all on public.%I to service_role',t);
end loop; end $$;
create or replace function public.nalssi_choose(i uuid,r jsonb) returns void language plpgsql as $$
begin
perform pg_advisory_xact_lock(534819);
insert into public.nalssi_choices(id,record) values(i,r) on conflict do nothing;
delete from public.nalssi_choices where id in (select id from public.nalssi_choices order by chosen_at desc,id desc offset 3);
end $$;
create or replace function public.nalssi_claim(key_name text,claim_token uuid,seconds int) returns boolean language sql as $$
with claimed as (insert into public.nalssi_claims(k,token,until_at) values(key_name,claim_token,now()+make_interval(secs=>seconds))
on conflict(k) do update set token=excluded.token,until_at=excluded.until_at
where not nalssi_claims.done and nalssi_claims.until_at<now() returning k) select exists(select from claimed)
$$;
revoke all on function public.nalssi_choose(uuid,jsonb), public.nalssi_claim(text,uuid,int) from public,anon,authenticated;
grant execute on function public.nalssi_choose(uuid,jsonb), public.nalssi_claim(text,uuid,int) to service_role;
commit;
