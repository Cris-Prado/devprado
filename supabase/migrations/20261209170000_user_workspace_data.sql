-- DevPrado: armazenamento persistente por usuário
-- Execute no SQL Editor do projeto Supabase já usado pelo DevPrado.

create table if not exists public.user_workspace_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  data_key text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, data_key)
);

alter table public.user_workspace_data enable row level security;

create policy "Users can read their own workspace data"
on public.user_workspace_data for select
to authenticated
using (auth.uid() = user_id);

create policy "Users can insert their own workspace data"
on public.user_workspace_data for insert
to authenticated
with check (auth.uid() = user_id);

create policy "Users can update their own workspace data"
on public.user_workspace_data for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete their own workspace data"
on public.user_workspace_data for delete
to authenticated
using (auth.uid() = user_id);

create index if not exists user_workspace_data_updated_at_idx
on public.user_workspace_data (user_id, updated_at desc);

grant select, insert, update, delete on public.user_workspace_data to authenticated;
