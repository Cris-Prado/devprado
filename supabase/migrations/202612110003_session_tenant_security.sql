-- Preserve every existing row while allowing a user to write the same key in
-- multiple organizations. Private and organization keys have separate scopes.
alter table public.workspace_data add column if not exists id uuid not null default gen_random_uuid();
alter table public.workspace_data drop constraint if exists workspace_data_pkey;
alter table public.workspace_data add primary key (id);
create unique index if not exists workspace_data_private_key_unique
  on public.workspace_data (user_id, data_key) where organization_id is null;

-- A member must not move existing data or companies to another tenant, or
-- change record ownership through a direct API request.
revoke update on public.workspace_data from public, anon, authenticated;
grant update (data, updated_at) on public.workspace_data to authenticated;
revoke update on public.organizations from public, anon, authenticated;
grant update (name) on public.organizations to authenticated;
revoke update on public.organization_companies from public, anon, authenticated;
grant update (name, document, contact, email, updated_at) on public.organization_companies to authenticated;

create or replace function public.save_workspace_data(
  p_organization_id uuid, p_data_key text, p_data jsonb, p_if_missing boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_organization_id is null then
    insert into public.workspace_data (user_id, organization_id, data_key, data)
    values (auth.uid(), null, p_data_key, p_data)
    on conflict (user_id, data_key) where organization_id is null
    do update set data = excluded.data, updated_at = now() where not p_if_missing;
  else
    insert into public.workspace_data (user_id, organization_id, data_key, data)
    values (auth.uid(), p_organization_id, p_data_key, p_data)
    on conflict (organization_id, data_key)
    do update set data = excluded.data, updated_at = now() where not p_if_missing;
  end if;
end;
$$;
revoke all on function public.save_workspace_data(uuid, text, jsonb, boolean) from public, anon;
grant execute on function public.save_workspace_data(uuid, text, jsonb, boolean) to authenticated;

-- The dashboard and settings can request the default organization concurrently.
create or replace function public.get_or_create_default_organization()
returns table(id uuid, name text, role text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_org_id uuid;
  v_name text;
  v_role text;
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text, 0));
  select o.id, o.name, m.role into v_org_id, v_name, v_role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = v_user
  order by m.created_at, m.organization_id
  limit 1;
  if v_org_id is null then
    select coalesce(nullif(trim(u.raw_user_meta_data->>'organization_name'), ''), 'Meu Workspace')
    into v_name from auth.users u where u.id = v_user;
    insert into public.organizations(name, created_by)
    values (left(v_name, 120), v_user)
    returning organizations.id, organizations.name into v_org_id, v_name;
    insert into public.organization_members(organization_id, user_id, role)
    values (v_org_id, v_user, 'owner');
    v_role := 'owner';
  end if;
  return query select v_org_id, v_name, v_role;
end;
$$;
revoke all on function public.get_or_create_default_organization() from public, anon;
grant execute on function public.get_or_create_default_organization() to authenticated;
