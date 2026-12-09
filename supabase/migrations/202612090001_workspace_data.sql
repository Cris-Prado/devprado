-- DevPrado: persistência dos dados do workspace por usuário.
create table if not exists public.workspace_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  data_key text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, data_key)
);

alter table public.workspace_data enable row level security;

drop policy if exists "Users can read their workspace data" on public.workspace_data;
create policy "Users can read their workspace data"
  on public.workspace_data for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their workspace data" on public.workspace_data;
create policy "Users can insert their workspace data"
  on public.workspace_data for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their workspace data" on public.workspace_data;
create policy "Users can update their workspace data"
  on public.workspace_data for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their workspace data" on public.workspace_data;
create policy "Users can delete their workspace data"
  on public.workspace_data for delete to authenticated
  using ((select auth.uid()) = user_id);

create index if not exists workspace_data_updated_at_idx
  on public.workspace_data (updated_at desc);
