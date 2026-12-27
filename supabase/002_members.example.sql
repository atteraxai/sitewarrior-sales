-- First create the users in Authentication > Users. Replace sample emails.
-- Run only after replacing them with actual account emails.
insert into public.sw_profiles(id,display_name,role)
select id,'Owner','admin' from auth.users where lower(email)=lower('owner@example.com')
on conflict(id) do update set display_name=excluded.display_name,role=excluded.role;
insert into public.sw_profiles(id,display_name,role)
select id,'Adi','sales' from auth.users where lower(email)=lower('adi@example.com')
on conflict(id) do update set display_name=excluded.display_name,role=excluded.role;
select id,display_name,role from public.sw_profiles;
