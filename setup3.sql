-- Pega esto en Supabase > SQL Editor > New query > Run  (categorias de accesos + tareas + permisos)
alter table shortcuts add column if not exists category text default 'General';

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null,
  priority text default 'media',
  due date,
  done boolean default false,
  created_at timestamptz default now());
alter table tasks enable row level security;
drop policy if exists "own tasks" on tasks;
create policy "own tasks" on tasks for all using (auth.uid()=user_id) with check (auth.uid()=user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
notify pgrst, 'reload schema';
