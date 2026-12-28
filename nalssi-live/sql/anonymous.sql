begin;
create table if not exists public.nalssi_profiles(uid uuid primary key, settings jsonb, history jsonb not null default '[]', active_at timestamptz not null default now());
create table if not exists public.nalssi_subscriptions(id text primary key, uid uuid not null references public.nalssi_profiles(uid), subscription jsonb not null);
create index if not exists nalssi_subscriptions_uid on public.nalssi_subscriptions(uid);
create table if not exists public.nalssi_mornings(uid uuid not null references public.nalssi_profiles(uid),day date not null,result jsonb not null, primary key(uid,day));
alter table public.nalssi_profiles enable row level security;
alter table public.nalssi_subscriptions enable row level security;
alter table public.nalssi_mornings enable row level security;
revoke all on public.nalssi_profiles,public.nalssi_subscriptions,public.nalssi_mornings from public,anon,authenticated;
grant select,insert,update on public.nalssi_profiles,public.nalssi_subscriptions,public.nalssi_mornings to service_role;
grant delete on public.nalssi_subscriptions to service_role;
create or replace function public.nalssi_profile_choose(u uuid,r jsonb) returns jsonb language plpgsql as $$
declare h jsonb;
begin
select history into strict h from public.nalssi_profiles where uid=u for update;
if not exists(select from jsonb_array_elements(h) e where e->>'id'=r->>'id') then
select jsonb_agg(v order by n) into h from jsonb_array_elements(jsonb_build_array(r)||h) with ordinality a(v,n) where n<=3;
update public.nalssi_profiles set history=h where uid=u;
end if;
return h;
end $$;
revoke all on function public.nalssi_profile_choose(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.nalssi_profile_choose(uuid,jsonb) to service_role;
commit;
