-- 기록 목록 폴더: 이름을 직접 정한 폴더에 기록을 담는다 (기록 하나는 폴더 하나에, 또는 어디에도 없음).
create table if not exists public.entry_folders (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 1 and 30),
  created_at  timestamptz not null default now(),
  unique (user_id, name)
);
create index if not exists entry_folders_user_idx on public.entry_folders (user_id, created_at);

alter table public.entry_folders enable row level security;
drop policy if exists "entry_folders: own" on public.entry_folders;
create policy "entry_folders: own" on public.entry_folders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 폴더를 지우면 담겨 있던 기록은 "폴더 없음"으로 돌아간다 (기록은 지우지 않는다)
alter table public.entries
  add column if not exists folder_id uuid references public.entry_folders(id) on delete set null;
create index if not exists entries_folder_idx on public.entries (folder_id) where folder_id is not null;
