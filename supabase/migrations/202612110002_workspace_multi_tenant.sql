-- Share operational workspace records within an organization while keeping user preferences private.
alter table public.workspace_data
  add column if not exists organization_id uuid references public.organizations(id) on delete cascade;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'workspace_data_organization_key_unique'
      and conrelid = 'public.workspace_data'::regclass
  ) then
    alter table public.workspace_data
      add constraint workspace_data_organization_key_unique unique (organization_id, data_key);
  end if;
end $$;

drop policy if exists "Users can read their workspace data" on public.workspace_data;
drop policy if exists "Users can insert their workspace data" on public.workspace_data;
drop policy if exists "Users can update their workspace data" on public.workspace_data;
drop policy if exists "Users can delete their workspace data" on public.workspace_data;
drop policy if exists "Members can read organization workspace data" on public.workspace_data;
drop policy if exists "Members can insert organization workspace data" on public.workspace_data;
drop policy if exists "Members can update organization workspace data" on public.workspace_data;
drop policy if exists "Members can delete organization workspace data" on public.workspace_data;

create policy "Members can read organization workspace data"
on public.workspace_data for select to authenticated
using (
  (organization_id is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = workspace_data.organization_id
      and m.user_id = (select auth.uid())
  ))
  or (organization_id is null and user_id = (select auth.uid()))
);

create policy "Members can insert organization workspace data"
on public.workspace_data for insert to authenticated
with check (
  user_id = (select auth.uid())
  and (
    organization_id is null
    or exists (
      select 1 from public.organization_members m
      where m.organization_id = workspace_data.organization_id
        and m.user_id = (select auth.uid())
        and m.role <> 'viewer'
    )
  )
);

create policy "Members can update organization workspace data"
on public.workspace_data for update to authenticated
using (
  (organization_id is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = workspace_data.organization_id
      and m.user_id = (select auth.uid())
      and m.role <> 'viewer'
  ))
  or (organization_id is null and user_id = (select auth.uid()))
)
with check (
  (organization_id is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = workspace_data.organization_id
      and m.user_id = (select auth.uid())
      and m.role <> 'viewer'
  ))
  or (organization_id is null and user_id = (select auth.uid()))
);

create policy "Members can delete organization workspace data"
on public.workspace_data for delete to authenticated
using (
  (organization_id is not null and exists (
    select 1 from public.organization_members m
    where m.organization_id = workspace_data.organization_id
      and m.user_id = (select auth.uid())
      and m.role in ('owner','admin','manager')
  ))
  or (organization_id is null and user_id = (select auth.uid()))
);

create index if not exists workspace_data_organization_updated_idx
  on public.workspace_data (organization_id, updated_at desc);

grant select, insert, update, delete on public.workspace_data to authenticated;
