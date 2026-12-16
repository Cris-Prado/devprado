-- Runs after isolation.sql in the disposable CI database.
create role service_role nologin bypassrls;
create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  not_after timestamptz
);
create function auth.jwt() returns jsonb language sql stable
as $$ select jsonb_build_object('session_id', nullif(current_setting('devprado.test_session',true),'')) $$;

\ir ../migrations/20261215173000_deadline_push.sql

insert into auth.sessions (id, user_id) values
('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001'),
('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002');

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select set_config('devprado.test_session','20000000-0000-0000-0000-000000000001',false);
select public.enable_deadline_device('https://fcm.googleapis.com/fcm/send/test', repeat('a',87), repeat('b',22), 'UTC');

do $$ begin
  if not public.deadline_device_enabled('https://fcm.googleapis.com/fcm/send/test') then
    raise exception 'Device opt-in did not persist';
  end if;
  if has_function_privilege('authenticated','public.claim_deadline_push_deliveries()','execute')
    or has_table_privilege('authenticated','public.deadline_push_devices','select') then
    raise exception 'A client can read private push credentials';
  end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
select set_config('devprado.test_session','20000000-0000-0000-0000-000000000002',false);
do $$ begin
  if public.deadline_device_enabled('https://fcm.googleapis.com/fcm/send/test') then
    raise exception 'Another account can discover a registered device';
  end if;
  perform public.disable_deadline_device('https://fcm.googleapis.com/fcm/send/test');
end $$;
reset role;

update public.deadline_push_devices set enabled_at = now() - interval '20 minutes';
insert into public.workspace_data (user_id, organization_id, data_key, data)
values
 ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'devprado-chamados',
  jsonb_build_array(
    jsonb_build_object('id','due','status','Aberto','prazo',now() - interval '10 minutes'),
    jsonb_build_object('id','closed','status','Fechado','prazo',now() - interval '10 minutes'),
    jsonb_build_object('id','future','status','Aberto','prazo',now() + interval '10 minutes'))),
 ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'devprado-chamados',
  jsonb_build_array(jsonb_build_object('id','other-workspace','status','Aberto','prazo',now() - interval '10 minutes')));

set role service_role;
do $$
declare
  delivery record;
begin
  select * into strict delivery from public.claim_deadline_push_deliveries();
  if delivery.source <> 'chamados' then raise exception 'Unexpected notification category'; end if;
  perform public.finish_deadline_push_delivery(delivery.delivery_id,delivery.device_id,true,false);
  if exists (select from public.claim_deadline_push_deliveries()) then raise exception 'Duplicate delivery'; end if;
end
$$;
reset role;

delete from auth.sessions where id = '20000000-0000-0000-0000-000000000001';
do $$ begin
  if exists (select from public.deadline_push_devices) then raise exception 'Logged-out device remains subscribed'; end if;
end $$;
