create table public.personal_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 160),
  body text not null default '',
  updated_at timestamptz not null default now()
);
create index personal_notes_owner_time on public.personal_notes(user_id, updated_at desc);
alter table public.personal_notes enable row level security;
revoke all on public.personal_notes from public, anon, authenticated;
grant select, insert, update, delete on public.personal_notes to authenticated;
create policy own_notes on public.personal_notes for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
