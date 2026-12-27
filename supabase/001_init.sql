-- SiteWarrior Sales V5. Run once in the new project's SQL Editor.
begin;
create table if not exists public.sw_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null unique check (length(display_name) between 1 and 100),
  role text not null check (role in ('admin','sales','viewer','scout'))
);
create or replace function public.sw_role() returns text
language sql stable security definer set search_path = pg_catalog, public
as $$ select role from public.sw_profiles where id = auth.uid() $$;
revoke all on function public.sw_role() from public, anon, authenticated;
grant execute on function public.sw_role() to authenticated;
alter table public.sw_profiles enable row level security;
revoke all on public.sw_profiles from anon, authenticated;
grant select on public.sw_profiles to authenticated;
drop policy if exists sw_member_read on public.sw_profiles;
create policy sw_member_read on public.sw_profiles for select to authenticated using (public.sw_role() is not null);

create table if not exists public.sw_settings (
  id text primary key check (id='workspace'),
  data jsonb not null
);
create table if not exists public.sw_audit (
  rev bigint generated always as identity primary key,
  actor uuid not null,
  actor_name text not null,
  stamp timestamptz not null default now(),
  changes jsonb not null
);
do $$
declare s text; t text;
begin
  foreach s in array array['leads','offers','messages','icps','inbox','providers','quality','campaigns','prototypes','rules','logs','settings','audit'] loop
    t := 'sw_' || s;
    if s not in ('settings','audit') then
      execute format('create table if not exists public.%I (id text primary key check (id ~ ''^[A-Za-z0-9_-]{1,100}$''), data jsonb not null check (jsonb_typeof(data) = ''object'' and data->>''id'' = id))',t);
    end if;
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('drop policy if exists sw_member_read on public.%I',t);
    execute format('create policy sw_member_read on public.%I for select to authenticated using (public.sw_role() is not null)',t);
  end loop;
end $$;
create index if not exists sw_leads_market on public.sw_leads ((data->>'region'));
create index if not exists sw_leads_stage on public.sw_leads ((data->>'stage'));
create index if not exists sw_leads_owner on public.sw_leads ((data->>'owner'));
create index if not exists sw_leads_followup on public.sw_leads ((data->>'followup'));

-- A snapshot is built on demand from independent records.
create or replace function public.sw_snapshot() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare body jsonb; rows jsonb; s text; profile public.sw_profiles%rowtype;
begin
  select * into profile from public.sw_profiles where id=auth.uid();
  if not found then raise exception 'Membership required' using errcode='42501'; end if;
  select data into body from public.sw_settings where id='workspace';
  if body is not null then
    foreach s in array array['leads','offers','messages','icps','inbox','providers','quality','campaigns','prototypes','rules','logs'] loop
      execute format('select coalesce(jsonb_agg(data order by data->>''at'' desc nulls last,id),''[]''::jsonb) from public.%I','sw_'||s) into rows;
      body := body || jsonb_build_object(s, rows);
    end loop;
  end if;
  return jsonb_build_object('rev',coalesce((select max(rev) from public.sw_audit),0),'body',body,'login',profile.display_name,'role',profile.role,'user_id',profile.id,
   'team',(select coalesce(jsonb_agg(display_name order by display_name),'[]'::jsonb) from public.sw_profiles where role in ('admin','sales')));
end $$;

create or replace function public.sw_revision() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, public
as $$
declare profile public.sw_profiles%rowtype;
begin
 select * into profile from public.sw_profiles where id=auth.uid();
 if not found then raise exception 'Membership required' using errcode='42501'; end if;
 return jsonb_build_object('rev',coalesce((select max(rev) from public.sw_audit),0),'role',profile.role,'login',profile.display_name,'team',(select coalesce(jsonb_agg(display_name order by display_name),'[]'::jsonb) from public.sw_profiles where role in ('admin','sales')));
end $$;
revoke all on function public.sw_revision() from public, anon, authenticated;
grant execute on function public.sw_revision() to authenticated;

-- Atomic per-record compare and swap. Unrelated records can be changed concurrently.
create or replace function public.sw_apply(p_changes jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare profile public.sw_profiles%rowtype; c jsonb; s text; k text; old_value jsonb; next_value jsonb; actual jsonb; r bigint; summary jsonb := '[]'::jsonb;
begin
  select * into profile from public.sw_profiles where id=auth.uid();
  if not found or profile.role not in ('admin','sales') then raise exception 'Write forbidden' using errcode='42501'; end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)>25000 or octet_length(p_changes::text)>16000000 then raise exception 'Invalid batch' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(594126811);
  for c in select value from jsonb_array_elements(p_changes) loop
    s:=c->>'section'; k:=c->>'id';
    old_value:=nullif(c->'before','null'::jsonb); next_value:=nullif(c->'after','null'::jsonb);
    if s is null or s not in ('leads','offers','messages','icps','inbox','providers','quality','campaigns','prototypes','rules','logs','settings') or k is null or k !~ '^[A-Za-z0-9_-]{1,100}$' or (s='settings' and k<>'workspace') then
      raise exception 'Invalid record' using errcode='22023';
    end if;
    if profile.role='sales' and (s not in ('leads','logs','inbox','prototypes','quality') or (s in ('leads','logs') and next_value is null) or (s='logs' and old_value is not null)) then raise exception 'Section forbidden' using errcode='42501'; end if;
    actual:=null;
    execute format('select data from public.%I where id=$1','sw_'||s) into actual using k;
    if actual is distinct from old_value then raise exception 'Record changed: %/%',s,k using errcode='40001'; end if;
    if next_value is null then
      if s='settings' then raise exception 'Settings required' using errcode='22023'; end if;
      execute format('delete from public.%I where id=$1','sw_'||s) using k;
    else
      if jsonb_typeof(next_value) <> 'object' or (s<>'settings' and next_value->>'id' is distinct from k) then raise exception 'Invalid data' using errcode='22023'; end if;
      if s='leads' and (coalesce(length(trim(next_value->>'name')),0)=0 or jsonb_typeof(next_value->'name') is distinct from 'string' or (next_value->>'status'='Verified' and coalesce(length(trim(next_value->>'evidence')),0)=0)) then raise exception 'Lead name/evidence required' using errcode='22023'; end if;
      if s='leads' and (coalesce(next_value->>'currency','') not in ('USD','GBP','EUR','PLN') or coalesce(next_value->>'status','') not in ('Review','Verified','Rejected','Suppressed') or coalesce(next_value->>'stage','') not in ('New','Contacted','Replied','Interested','Meeting booked','Proposal sent','Deposit paid','Closed won','Closed lost') or jsonb_typeof(next_value->'value') is distinct from 'number' or jsonb_typeof(next_value->'deposit') is distinct from 'number' or (next_value->>'value')::numeric<0 or (next_value->>'deposit')::numeric<0) then raise exception 'Invalid lead fields' using errcode='22023'; end if;
      if s='settings' and (coalesce(next_value->>'goal','') !~ '^[1-9][0-9]{0,8}$' or coalesce(next_value->>'daily','') !~ '^[1-9][0-9]{0,8}$') then raise exception 'Invalid targets' using errcode='22023'; end if;
      execute format('insert into public.%I(id,data) values($1,$2) on conflict(id) do update set data=excluded.data','sw_'||s) using k,next_value;
    end if;
    summary:=summary||jsonb_build_array(jsonb_build_object('section',s,'id',k,'from_stage',old_value->>'stage','to_stage',next_value->>'stage'));
  end loop;
  if not exists(select 1 from public.sw_settings where id='workspace') then raise exception 'Admin must initialize first' using errcode='42501'; end if;
  if jsonb_array_length(summary)>0 then
    insert into public.sw_audit(actor,actor_name,changes) values(profile.id,profile.display_name,summary) returning rev into r;
  end if;
  return jsonb_build_object('rev',coalesce(r,(select max(rev) from public.sw_audit),0));
end $$;
revoke all on function public.sw_snapshot() from public, anon, authenticated;
revoke all on function public.sw_apply(jsonb) from public, anon, authenticated;
grant execute on function public.sw_snapshot() to authenticated;
grant execute on function public.sw_apply(jsonb) to authenticated;

-- Reporting views stay subject to membership RLS through invoker security.
create or replace view public.sw_markets with (security_invoker=true) as
 select coalesce(nullif(data->>'region',''),'Unspecified') as market, count(*) as leads from public.sw_leads group by 1;
create or replace view public.sw_deals with (security_invoker=true) as
 select id as lead_id,data->>'stage' as stage,data->>'currency' as currency,data->'value' as value,data->'deposit' as collected from public.sw_leads;
create or replace view public.sw_follow_ups with (security_invoker=true) as
 select id as lead_id,data->>'followup' as due,data->>'owner' as owner,data->>'stage' as stage from public.sw_leads where coalesce(data->>'followup','')<>'';
revoke all on public.sw_markets,public.sw_deals,public.sw_follow_ups from anon,authenticated;
grant select on public.sw_markets,public.sw_deals,public.sw_follow_ups to authenticated;

-- Private files. Only active team members can read; only sales/admin can upload.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('sw-evidence','sw-evidence',false,10485760,array['image/png','image/jpeg','image/webp','application/pdf'])
on conflict(id) do nothing;
drop policy if exists sw_evidence_read on storage.objects;
create policy sw_evidence_read on storage.objects for select to authenticated
using(bucket_id='sw-evidence' and public.sw_role() is not null);
drop policy if exists sw_evidence_insert on storage.objects;
create policy sw_evidence_insert on storage.objects for insert to authenticated
with check(bucket_id='sw-evidence' and public.sw_role() in ('admin','sales') and (storage.foldername(name))[1]=auth.uid()::text);
drop policy if exists sw_evidence_delete on storage.objects;
create policy sw_evidence_delete on storage.objects for delete to authenticated
using(bucket_id='sw-evidence' and public.sw_role()='admin');
-- Realtime on audit only, with RLS. Polling remains fallback.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='sw_audit') then
    alter publication supabase_realtime add table public.sw_audit;
  end if;
end $$;
commit;
