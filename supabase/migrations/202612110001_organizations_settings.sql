-- Multi-tenant base for DevPrado: organizations, members and client companies.
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organizations_created_by_idx on public.organizations(created_by);

create table if not exists public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','admin','manager','member','viewer')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index if not exists organization_members_user_idx on public.organization_members(user_id);

create table if not exists public.organization_companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 160),
  document text not null default '',
  contact text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists organization_companies_org_name_idx on public.organization_companies(organization_id, name);

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_companies enable row level security;

drop policy if exists "Members can view their organizations" on public.organizations;
create policy "Members can view their organizations" on public.organizations
for select to authenticated using (
  exists (select 1 from public.organization_members m
    where m.organization_id = organizations.id and m.user_id = (select auth.uid()))
);
drop policy if exists "Admins can update their organizations" on public.organizations;
create policy "Admins can update their organizations" on public.organizations
for update to authenticated using (
  exists (select 1 from public.organization_members m
    where m.organization_id = organizations.id and m.user_id = (select auth.uid()) and m.role in ('owner','admin'))
) with check (
  exists (select 1 from public.organization_members m
    where m.organization_id = organizations.id and m.user_id = (select auth.uid()) and m.role in ('owner','admin'))
);

drop policy if exists "Members can view organization membership" on public.organization_members;
drop policy if exists "Users can view their own memberships" on public.organization_members;
create policy "Users can view their own memberships" on public.organization_members
for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Members can view organization companies" on public.organization_companies;
create policy "Members can view organization companies" on public.organization_companies
for select to authenticated using (
  exists (select 1 from public.organization_members m
    where m.organization_id = organization_companies.organization_id and m.user_id = (select auth.uid()))
);
drop policy if exists "Admins can insert organization companies" on public.organization_companies;
create policy "Admins can insert organization companies" on public.organization_companies
for insert to authenticated with check (
  exists (select 1 from public.organization_members m
    where m.organization_id = organization_companies.organization_id and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists "Admins can update organization companies" on public.organization_companies;
create policy "Admins can update organization companies" on public.organization_companies
for update to authenticated using (
  exists (select 1 from public.organization_members m
    where m.organization_id = organization_companies.organization_id and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager'))
) with check (
  exists (select 1 from public.organization_members m
    where m.organization_id = organization_companies.organization_id and m.user_id = (select auth.uid()) and m.role in ('owner','admin','manager'))
);
drop policy if exists "Admins can delete organization companies" on public.organization_companies;
create policy "Admins can delete organization companies" on public.organization_companies
for delete to authenticated using (
  exists (select 1 from public.organization_members m
    where m.organization_id = organization_companies.organization_id and m.user_id = (select auth.uid()) and m.role in ('owner','admin'))
);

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

  select o.id, o.name, m.role into v_org_id, v_name, v_role
  from public.organization_members m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = v_user
  order by m.created_at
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

grant select, update on public.organizations to authenticated;
grant select on public.organization_members to authenticated;
grant select, insert, update, delete on public.organization_companies to authenticated;
