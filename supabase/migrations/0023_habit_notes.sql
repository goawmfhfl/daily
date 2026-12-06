-- 지속활동을 체크하고 남기는 한 줄 메모. 체크(활동 × 날짜) 하나에 메모 하나.
-- 체크를 풀어도(done=false) 메모는 지우지 않는다: 다시 체크하면 그대로 돌아온다 (모아 보기는 done 만).
alter table public.habit_checks
  add column if not exists note text,
  add column if not exists noted_at timestamptz;

alter table public.habit_checks drop constraint if exists habit_checks_note_valid;
alter table public.habit_checks add constraint habit_checks_note_valid
  check (note is null or char_length(note) between 1 and 300);

create index if not exists habit_checks_notes_idx
  on public.habit_checks (user_id, entry_date desc) where note is not null;

-- habit_note_insights: 메모 돌아보기 (AI). 전체(scope='all') 또는 활동 하나(scope=활동 id).
-- 정리한 뒤로 메모가 바뀌면(source_sig) 다시 정리할 수 있다.
create table if not exists public.habit_note_insights (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  scope         text not null,
  -- 활동 하나를 정리한 것이면 그 활동 (활동을 지우면 함께 지운다)
  habit_id      uuid references public.habits(id) on delete cascade,
  content_json  jsonb not null,
  model         text not null,
  note_count    int not null default 0,
  source_sig    text not null,
  created_at    timestamptz not null default now(),
  unique (user_id, scope),
  constraint habit_note_insights_scope_valid check (
    (scope = 'all' and habit_id is null) or (habit_id is not null and scope = habit_id::text)
  )
);
alter table public.habit_note_insights enable row level security;
drop policy if exists "habit_note_insights: own" on public.habit_note_insights;
create policy "habit_note_insights: own" on public.habit_note_insights
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
