\set ON_ERROR_STOP on
select current_database() = 'devprado_security_test' as safe_database \gset
\if :safe_database
\else
\echo 'Execute somente em um banco descartável chamado devprado_security_test.'
\quit 1
\endif

create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;

\ir ../migrations/202612090001_workspace_data.sql
\ir ../migrations/20261209170000_user_workspace_data.sql
\ir ../migrations/202612110001_organizations_settings.sql
\ir ../migrations/202612110002_workspace_multi_tenant.sql

insert into auth.users(id) values
 ('00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000002'),
 ('00000000-0000-0000-0000-000000000003');
insert into public.workspace_data(user_id,data_key,data) values
 ('00000000-0000-0000-0000-000000000001', 'legacy', '{"preserved":true}');
insert into public.user_workspace_data(user_id,data_key,data) values
 ('00000000-0000-0000-0000-000000000001', 'private-old', '{"preserved":true}');
insert into public.organizations(id,name,created_by) values
 ('10000000-0000-0000-0000-000000000001','A','00000000-0000-0000-0000-000000000001'),
 ('10000000-0000-0000-0000-000000000002','B','00000000-0000-0000-0000-000000000002');
insert into public.organization_members(organization_id,user_id,role) values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','owner'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','owner'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','member'),
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000003','viewer');
insert into public.organization_companies(id,organization_id,name) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Cliente A');

\ir ../migrations/202612110003_session_tenant_security.sql

set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
select public.save_workspace_data(null,'private','{"owner":"A"}');
select public.save_workspace_data('10000000-0000-0000-0000-000000000001','tasks','{"org":"A"}');
select public.save_workspace_data('10000000-0000-0000-0000-000000000002','tasks','{"org":"B"}');
select public.save_workspace_data('10000000-0000-0000-0000-000000000001','tasks','{"overwritten":true}',true);
do $$ begin
  if (select count(*) from public.workspace_data where data_key='legacy' and data @> '{"preserved":true}') <> 1
    then raise exception 'Legacy record lost'; end if;
  if (select count(*) from public.workspace_data where data_key='tasks') <> 2
    then raise exception 'Multiple organizations cannot use the same key'; end if;
  if (select data from public.workspace_data where organization_id='10000000-0000-0000-0000-000000000001' and data_key='tasks') <> '{"org":"A"}'::jsonb
    then raise exception 'Legacy import overwrote existing data'; end if;
  begin
    update public.workspace_data set organization_id='10000000-0000-0000-0000-000000000002'
      where organization_id='10000000-0000-0000-0000-000000000001';
    raise exception 'Tenant transfer was allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.organization_companies set organization_id='10000000-0000-0000-0000-000000000002'
      where id='20000000-0000-0000-0000-000000000001';
    raise exception 'Company tenant transfer was allowed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
do $$ begin
  if exists(select 1 from public.workspace_data where data_key in ('legacy','private'))
    then raise exception 'Private records leaked'; end if;
  if exists(select 1 from public.user_workspace_data where data_key='private-old')
    then raise exception 'Legacy private records leaked'; end if;
  if exists(select 1 from public.organization_companies where id='20000000-0000-0000-0000-000000000001')
    then raise exception 'Company leaked'; end if;
  if exists(select 1 from public.workspace_data where organization_id='10000000-0000-0000-0000-000000000001')
    then raise exception 'Organization data leaked'; end if;
  if exists(select 1 from public.organizations where id='10000000-0000-0000-0000-000000000001')
    then raise exception 'Organization leaked'; end if;
  begin
    perform public.save_workspace_data('10000000-0000-0000-0000-000000000001','stolen','{}');
    raise exception 'Cross-tenant insertion was allowed';
  exception when insufficient_privilege then null; end;
end $$;
select public.save_workspace_data('10000000-0000-0000-0000-000000000002','tasks','{"updated":"B"}');

select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000003',false);
do $$ begin
  if not exists(select 1 from public.workspace_data where organization_id='10000000-0000-0000-0000-000000000001')
    then raise exception 'Viewer cannot read organization'; end if;
  begin
    perform public.save_workspace_data('10000000-0000-0000-0000-000000000001','tasks','{"attack":true}');
    raise exception 'Viewer write was allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.save_workspace_data(uuid,text,jsonb,boolean)', 'execute')
    or has_function_privilege('anon', 'public.get_or_create_default_organization()', 'execute')
    then raise exception 'Anonymous users can execute workspace functions'; end if;
end $$;
\echo 'RLS and data preservation checks passed.'

\ir deadline_push.sql
