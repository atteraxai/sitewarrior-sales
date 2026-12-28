-- Run in SQL Editor after 003. Synthetic data, all writes rolled back.
begin;
do $$
declare aid uuid; key1 jsonb; key2 jsonb; batch jsonb; reply jsonb; rec uuid; rec2 uuid; lead text; oldlead jsonb; merged jsonb; before_count bigint; r jsonb;
begin
 if has_table_privilege('anon','public.sw_myco_queue','SELECT') or has_table_privilege('authenticated','public.sw_myco_keys','SELECT') or has_table_privilege('anon','public.sw_leads','SELECT') or has_function_privilege('anon','public.sw_myco_console()','EXECUTE') or has_function_privilege('anon','public.sw_myco_review(uuid,text,text)','EXECUTE') or has_function_privilege('anon','public.sw_myco_key()','EXECUTE') or not has_function_privilege('anon','public.sw_myco_submit(jsonb)','EXECUTE') then raise exception 'Grant isolation test failed'; end if;
 -- SQL-editor-only test simulates role context inside THIS rolled-back transaction.
 perform set_config('request.jwt.claim.sub','',true); perform set_config('request.jwt.claims','{}',true);
 perform set_config('request.headers','{}',true);
 begin perform public.sw_myco_ping(); raise exception 'Expected no-key denial'; exception when insufficient_privilege then null; end;
 begin perform public.sw_myco_issue('test'); raise exception 'Expected anonymous issue denial'; exception when insufficient_privilege then null; end;
 select id into aid from public.sw_profiles where role='admin' order by id limit 1; if aid is null then raise exception 'An admin profile is required for the rollback test'; end if;
 perform set_config('request.jwt.claim.sub',aid::text,true); perform set_config('request.jwt.claims',jsonb_build_object('sub',aid,'role','authenticated')::text,true);
 select count(*) into before_count from public.sw_leads;
 key1:=public.sw_myco_issue('ROLLBACK CHECK 1'); key2:=public.sw_myco_issue('ROLLBACK CHECK 2');
 perform set_config('request.headers',jsonb_build_object('x-sw-myco-token',key1->>'token')::text,true);
 if public.sw_myco_ping()->>'ok' is distinct from 'true' then raise exception 'Ping failed'; end if;
 batch:=jsonb_build_array(jsonb_build_object('external_id','check:'||gen_random_uuid(),'name','MYCO ROLLBACK FIXTURE '||gen_random_uuid(),'region','Synthetic','source_url','https://example.com/','evidence','Synthetic rollback fixture only'));
 reply:=public.sw_myco_submit(batch); rec:=(reply->'receipts'->0->>'receipt')::uuid;
 if (reply->>'accepted')::int<>1 or (select count(*) from public.sw_leads)<>before_count then raise exception 'Intake must not create leads'; end if;
 reply:=public.sw_myco_submit(batch); if (reply->>'accepted')::int<>0 or (reply->'receipts'->0->>'receipt')::uuid<>rec then raise exception 'Idempotence failed'; end if;
 begin perform public.sw_myco_submit(jsonb_set(batch,'{0,evidence}','"different"')); raise exception 'Expected ID conflict'; exception when unique_violation then null; end;
 begin perform public.sw_myco_submit(jsonb_set(batch,'{0,stage}','"Interested"')); raise exception 'Expected invalid payload denial'; exception when invalid_parameter_value then null; end;
 if public.sw_myco_receipt(rec)->>'status'<>'queued' then raise exception 'Own receipt failed'; end if;
 perform set_config('request.headers',jsonb_build_object('x-sw-myco-token',key2->>'token')::text,true);
 begin perform public.sw_myco_receipt(rec); raise exception 'Expected cross-key receipt denial'; exception when insufficient_privilege then null; end;
 r:=public.sw_myco_review(rec,'approved',null); lead:=r->>'lead_id'; select data into oldlead from public.sw_leads where id=lead;
 if oldlead->>'stage'<>'New' or oldlead->>'status'<>'Review' or (oldlead->>'deposit')::int<>0 or (oldlead->>'value')::int<>0 then raise exception 'Unexpected lead fields'; end if;
 batch:=jsonb_set(jsonb_set(batch,'{0,external_id}',to_jsonb('check:'||gen_random_uuid())),'{0,contact}','"Synthetic contact"');
 reply:=public.sw_myco_submit(batch); rec2:=(reply->'receipts'->0->>'receipt')::uuid;
 begin perform public.sw_myco_review(rec2,'approved',null); raise exception 'Expected duplicate denial'; exception when serialization_failure then null; end;
 perform public.sw_myco_review(rec2,'merged',lead); select data into merged from public.sw_leads where id=lead;
 if merged->>'contact'<>'Synthetic contact' or merged->'stage' is distinct from oldlead->'stage' or merged->'deposit' is distinct from oldlead->'deposit' or (select count(*) from public.sw_leads)<>before_count+1 then raise exception 'Merge protection failed'; end if;
 if position(key1->>'token' in public.sw_myco_console()::text)>0 or position(key2->>'token' in public.sw_myco_console()::text)>0 then raise exception 'Key exposed in console'; end if;
 perform public.sw_myco_revoke((key2->>'id')::uuid);
 begin perform public.sw_myco_ping(); raise exception 'Expected revoked key denial'; exception when insufficient_privilege then null; end;
 raise notice 'MYCO_CHECKS_OK: role isolation, ping, queue, idempotency, cross-key denial, approval, duplicate, merge, revocation';
end $$;
rollback;
select 'MYCO_CHECKS_OK (all synthetic writes rolled back)' as result;
