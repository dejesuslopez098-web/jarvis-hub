-- Pega TODO esto en Supabase > SQL Editor > New query > Run (una sola vez)
create table if not exists shortcuts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null, url text not null, icon text default '🔗',
  created_at timestamptz default now());
create table if not exists notebooks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null, created_at timestamptz default now());
create table if not exists notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  notebook_id uuid not null references notebooks(id) on delete cascade,
  title text default '', content text default '', updated_at timestamptz default now());
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  notebook_id uuid references notebooks(id) on delete set null,
  name text not null, path text not null, size bigint, type text,
  created_at timestamptz default now());

alter table shortcuts enable row level security;
alter table notebooks enable row level security;
alter table notes enable row level security;
alter table files enable row level security;

create policy "own shortcuts" on shortcuts for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "own notebooks" on notebooks for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "own notes" on notes for all using (auth.uid()=user_id) with check (auth.uid()=user_id);
create policy "own files" on files for all using (auth.uid()=user_id) with check (auth.uid()=user_id);

insert into storage.buckets (id, name, public) values ('hub-files','hub-files',false) on conflict do nothing;
create policy "own storage select" on storage.objects for select to authenticated
  using (bucket_id='hub-files' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "own storage insert" on storage.objects for insert to authenticated
  with check (bucket_id='hub-files' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "own storage delete" on storage.objects for delete to authenticated
  using (bucket_id='hub-files' and (storage.foldername(name))[1]=auth.uid()::text);
