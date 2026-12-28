-- SiteWarrior Myco intake v1. Additive migration; no changes to existing leads or auth.
begin;
create table if not exists public.sw_myco_keys (
 id uuid primary key default gen_random_uuid(), label text not null check(length(label) between 1 and 80),
 token_hash bytea not null unique, created_by uuid not null, created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '90 days'), revoked_at timestamptz, last_seen timestamptz
);
create table if not exists public.sw_myco_queue (
 id uuid primary key default gen_random_uuid(), key_id uuid not null references public.sw_myco_keys(id),
 external_id text not null, payload jsonb not null, status text not null default 'queued' check(status in ('queued','approved','merged','rejected')),
 received_at timestamptz not null default now(), reviewed_at timestamptz, reviewed_by uuid, lead_id text,
 unique(key_id,external_id)
);
create index if not exists sw_myco_queue_pending on public.sw_myco_queue(status,received_at);
create index if not exists sw_myco_queue_rate on public.sw_myco_queue(key_id,received_at);
alter table public.sw_myco_keys enable row level security;
alter table public.sw_myco_queue enable row level security;
revoke all on public.sw_myco_keys,public.sw_myco_queue from public,anon,authenticated;

create or replace function public.sw_myco_key() returns uuid language plpgsql security definer set search_path=pg_catalog,public as $$
declare t text; k uuid;
begin
 t:=coalesce(nullif(current_setting('request.headers',true),''),'{}')::jsonb->>'x-sw-myco-token';
 if t is null or t !~ '^swm_[a-f0-9]{64}$' then raise exception 'Integration credential required' using errcode='42501'; end if;
 select id into k from public.sw_myco_keys where token_hash=sha256(convert_to(t,'UTF8')) and revoked_at is null and expires_at>now() for update;
 if k is null then raise exception 'Integration credential invalid or expired' using errcode='42501'; end if;
 return k;
end $$;

create or replace function public.sw_myco_issue(p_label text) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare t text; k uuid; e timestamptz;
begin
 if public.sw_role() is distinct from 'admin' then raise exception 'Admin required' using errcode='42501'; end if;
 if p_label is null or length(trim(p_label)) not between 1 and 80 then raise exception 'Invalid label' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(594126811);
 if (select count(*) from public.sw_myco_keys where revoked_at is null and expires_at>now())>=5 then raise exception 'Maximum 5 active keys; revoke an old key first' using errcode='22023'; end if;
 t:='swm_'||replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
 insert into public.sw_myco_keys(label,token_hash,created_by) values(trim(p_label),sha256(convert_to(t,'UTF8')),auth.uid()) returning id,expires_at into k,e;
 insert into public.sw_audit(actor,actor_name,changes) select id,display_name,jsonb_build_array(jsonb_build_object('section','myco_keys','id',k,'action','issued')) from public.sw_profiles where id=auth.uid();
 return jsonb_build_object('id',k,'token',t,'expires_at',e);
end $$;

create or replace function public.sw_myco_revoke(p_id uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare changed boolean;
begin
 if public.sw_role() is distinct from 'admin' then raise exception 'Admin required' using errcode='42501'; end if;
 update public.sw_myco_keys set revoked_at=now() where id=p_id and revoked_at is null; changed:=found;
 if changed then insert into public.sw_audit(actor,actor_name,changes) select id,display_name,jsonb_build_array(jsonb_build_object('section','myco_keys','id',p_id,'action','revoked')) from public.sw_profiles where id=auth.uid(); end if;
 return jsonb_build_object('ok',changed);
end $$;

create or replace function public.sw_myco_ping() returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare k uuid;
begin
 k:=public.sw_myco_key(); update public.sw_myco_keys set last_seen=now() where id=k;
 return jsonb_build_object('ok',true,'version',1,'scope','submit-and-own-receipts');
end $$;

create or replace function public.sw_myco_submit(p_batch jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare k uuid; x jsonb; d jsonb; eid text; q public.sw_myco_queue%rowtype; outbox jsonb:='[]'; new_count int:=0;
begin
 -- Lock ordering matches review and key issue; serialized queue admission prevents quota races.
 if jsonb_typeof(p_batch) is distinct from 'array' or octet_length(p_batch::text)>350000 then raise exception 'Invalid batch' using errcode='22023'; end if;
 if jsonb_array_length(p_batch) not between 1 and 100 then raise exception 'Batch must contain 1-100 leads' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(594126811); k:=public.sw_myco_key();
 for x in select value from jsonb_array_elements(p_batch) loop
  if jsonb_typeof(x) is distinct from 'object' then raise exception 'Invalid lead object' using errcode='22023'; end if;
  if exists(select 1 from jsonb_each(x) a where a.key not in ('external_id','name','industry','region','city','icp','website','email','phone','instagram','contact','channel','finding','evidence','source_url','notes') or jsonb_typeof(a.value)<>'string' or length(a.value#>>'{}')>4000) then raise exception 'Unsupported field, type or size' using errcode='22023'; end if;
  eid:=x->>'external_id';
  if eid is null or eid !~ '^[A-Za-z0-9_.:-]{1,120}$' or length(trim(coalesce(x->>'name',''))) not between 1 and 200 or length(trim(coalesce(x->>'evidence',''))) not between 1 and 4000 then raise exception 'External ID, name and evidence required' using errcode='22023'; end if;
  if coalesce(x->>'source_url','') !~* '^https?://[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}(:[0-9]{1,5})?([/?#][^[:space:]]*)?$' or (coalesce(x->>'website','')<>'' and x->>'website' !~* '^https?://[a-z0-9][a-z0-9.-]*\.[a-z]{2,63}(:[0-9]{1,5})?([/?#][^[:space:]]*)?$') then raise exception 'Public http/https source URL required' using errcode='22023'; end if;
  if coalesce(x->>'channel','') not in ('','Email','Instagram','WhatsApp','Phone') then raise exception 'Invalid channel' using errcode='22023'; end if;
  select coalesce(jsonb_object_agg(a.key,trim(a.value#>>'{}')),'{}') into d from jsonb_each(x-'external_id') a;
  select * into q from public.sw_myco_queue where key_id=k and external_id=eid;
  if found then
   if q.payload is distinct from d then raise exception 'External ID already used with different content' using errcode='23505'; end if;
  else
   if (select count(*) from public.sw_myco_queue where key_id=k and received_at>now()-interval '24 hours')>=500 or (select count(*) from public.sw_myco_queue where status='queued')>=1000 then raise exception 'Intake quota reached; retry after review' using errcode='22023'; end if;
   insert into public.sw_myco_queue(key_id,external_id,payload) values(k,eid,d) returning * into q;
   new_count:=new_count+1;
  end if;
  outbox:=outbox||jsonb_build_array(jsonb_build_object('external_id',eid,'receipt',q.id,'status',q.status));
 end loop;
 update public.sw_myco_keys set last_seen=now() where id=k;
 return jsonb_build_object('accepted',new_count,'receipts',outbox);
end $$;

create or replace function public.sw_myco_receipt(p_id uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare k uuid; result jsonb;
begin
 k:=public.sw_myco_key();
 select jsonb_build_object('receipt',id,'external_id',external_id,'status',status,'received_at',received_at,'reviewed_at',reviewed_at) into result from public.sw_myco_queue where id=p_id and key_id=k;
 if result is null then raise exception 'Receipt not available' using errcode='42501'; end if;
 update public.sw_myco_keys set last_seen=now() where id=k; return result;
end $$;

create or replace function public.sw_myco_host(p_url text) returns text language sql immutable set search_path=pg_catalog,public as $$
 select regexp_replace(lower(coalesce(substring(trim(p_url) from '^(?:https?://)?([^/:?#]+)'),'')),'^www\.','')
$$;
create or replace function public.sw_myco_matches(p jsonb) returns table(id text,name text,region text,status text,stage text) language sql stable set search_path=pg_catalog,public as $$
 select l.id,l.data->>'name',l.data->>'region',l.data->>'status',l.data->>'stage' from public.sw_leads l
 where (lower(trim(l.data->>'name'))=lower(trim(p->>'name')) and (coalesce(trim(l.data->>'region'),'')='' or coalesce(trim(p->>'region'),'')='' or lower(trim(l.data->>'region'))=lower(trim(p->>'region'))))
 or (coalesce(trim(p->>'email'),'')<>'' and lower(trim(l.data->>'email'))=lower(trim(p->>'email')))
 or (coalesce(trim(p->>'instagram'),'')<>'' and lower(trim(l.data->>'instagram'))=lower(trim(p->>'instagram')))
 or (public.sw_myco_host(p->>'website') not in ('','instagram.com','facebook.com','linktr.ee','tiktok.com','linkedin.com','youtube.com','wa.me') and public.sw_myco_host(l.data->>'website')=public.sw_myco_host(p->>'website'))
 or (length(regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g'))>=8 and regexp_replace(coalesce(l.data->>'phone',''),'[^0-9]','','g')=regexp_replace(p->>'phone','[^0-9]','','g'))
$$;

create or replace function public.sw_myco_console() returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare role_name text; keys jsonb; rows jsonb; counts jsonb;
begin
 role_name:=public.sw_role(); if role_name is null or role_name not in ('admin','sales') then raise exception 'Review forbidden' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'label',label,'created_at',created_at,'expires_at',expires_at,'revoked_at',revoked_at,'last_seen',last_seen) order by created_at desc),'[]') into keys from public.sw_myco_keys where role_name='admin';
 select coalesce(jsonb_agg(to_jsonb(q)||jsonb_build_object('matches',coalesce((select jsonb_agg(to_jsonb(m)) from (select * from public.sw_myco_matches(q.payload) limit 20) m),'[]')) order by (q.status='queued') desc,q.received_at desc),'[]') into rows from (select id,external_id,payload,status,received_at,reviewed_at,lead_id from public.sw_myco_queue order by (status='queued') desc,received_at desc limit 100) q;
 select coalesce(jsonb_object_agg(s,n),'{}') into counts from (select status s,count(*) n from public.sw_myco_queue group by status) c;
 return jsonb_build_object('version',1,'keys',keys,'queue',rows,'counts',counts);
end $$;

create or replace function public.sw_myco_review(p_id uuid,p_decision text,p_lead_id text default null) returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare profile public.sw_profiles%rowtype; q public.sw_myco_queue%rowtype; d jsonb; l jsonb; lid text; f text; a jsonb; rev_id bigint;
begin
 select * into profile from public.sw_profiles where id=auth.uid();
 if not found or profile.role not in ('admin','sales') then raise exception 'Review forbidden' using errcode='42501'; end if;
 if p_decision is null or p_decision not in ('approved','merged','rejected') then raise exception 'Invalid decision' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(594126811);
 select * into q from public.sw_myco_queue where id=p_id for update;
 if not found then raise exception 'Queue item not found' using errcode='22023'; end if;
 if q.status<>'queued' then raise exception 'Already reviewed; reload queue' using errcode='40001'; end if;
 d:=q.payload;
 a:=jsonb_build_object('at',now(),'text','Myco research reviewed: '||coalesce(d->>'finding','')||' | Evidence: '||(d->>'evidence')||' | Source: '||(d->>'source_url'));
 if p_decision='approved' then
  if exists(select 1 from public.sw_myco_matches(d)) then raise exception 'Possible duplicate; merge or reject instead' using errcode='40001'; end if;
  lid:='myco-'||q.id::text;
  l:=jsonb_build_object('id',lid,'name',d->>'name','industry','','region','','city','','state','','continent','','zone','','language','','icp','','reason','','template','','provider','Myco','status','Review','stage','New','channel','','contact','','website','','email','','phone','','instagram','','owner','Unassigned','offer','','value',0,'currency','USD','deposit',0,'followup','','finding','','evidence','','notes','','created',current_date::text,'updated',current_date::text,'activity',jsonb_build_array(a));
  foreach f in array array['industry','region','city','icp','website','email','phone','instagram','contact','channel','finding','notes'] loop if d ? f then l:=jsonb_set(l,array[f],d->f); end if; end loop;
  l:=jsonb_set(l,'{evidence}',to_jsonb((d->>'evidence')||' | Source: '||(d->>'source_url')));
  insert into public.sw_leads(id,data) values(lid,l);
 elsif p_decision='merged' then
  if p_lead_id is null or not exists(select 1 from public.sw_myco_matches(d) m where m.id=p_lead_id) then raise exception 'Select a matching lead' using errcode='22023'; end if;
  lid:=p_lead_id; select data into l from public.sw_leads where id=lid for update;
  if l->>'status' in ('Suppressed','Rejected') or l->>'stage' in ('Closed won','Closed lost') then raise exception 'Protected lead: reject submission instead' using errcode='42501'; end if;
  -- Never replace verified fields, the source provider, sales stage, owner, price or payment.
  foreach f in array array['industry','region','city','icp','website','email','phone','instagram','contact','channel'] loop if coalesce(l->>f,'')='' and coalesce(d->>f,'')<>'' then l:=jsonb_set(l,array[f],d->f); end if; end loop;
  l:=jsonb_set(l,'{activity}',jsonb_build_array(a)||case when jsonb_typeof(l->'activity')='array' then l->'activity' else '[]'::jsonb end);
  l:=jsonb_set(l,'{updated}',to_jsonb(current_date::text));
  update public.sw_leads set data=l where id=lid;
 end if;
 update public.sw_myco_queue set status=p_decision,reviewed_at=now(),reviewed_by=profile.id,lead_id=lid where id=p_id;
 insert into public.sw_audit(actor,actor_name,changes) values(profile.id,profile.display_name,jsonb_build_array(jsonb_build_object('section','myco','id',p_id,'decision',p_decision,'lead_id',lid))) returning rev into rev_id;
 return jsonb_build_object('status',p_decision,'lead_id',lid,'rev',rev_id);
end $$;

-- All definer functions deny default public execution. No key is created by the migration.
revoke all on function public.sw_myco_key(),public.sw_myco_issue(text),public.sw_myco_revoke(uuid),public.sw_myco_ping(),public.sw_myco_submit(jsonb),public.sw_myco_receipt(uuid),public.sw_myco_host(text),public.sw_myco_matches(jsonb),public.sw_myco_console(),public.sw_myco_review(uuid,text,text) from public,anon,authenticated;
grant execute on function public.sw_myco_ping(),public.sw_myco_submit(jsonb),public.sw_myco_receipt(uuid) to anon;
grant execute on function public.sw_myco_issue(text),public.sw_myco_revoke(uuid),public.sw_myco_console(),public.sw_myco_review(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
