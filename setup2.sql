-- Pega esto en Supabase > SQL Editor > New query > Run (carpetas para MI PC)
create table if not exists folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  parent_id uuid references folders(id) on delete cascade,
  name text not null, created_at timestamptz default now());
alter table folders enable row level security;
drop policy if exists "own folders" on folders;
create policy "own folders" on folders for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
alter table files add column if not exists folder_id uuid references folders(id) on delete cascade;
