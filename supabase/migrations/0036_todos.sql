-- ───────── 오늘 할 일 (docs/todo.md) ─────────
-- todos: 할 일 하나가 한 행. 미룬 이력을 지우지 않고 moves 에 쌓아 리포트 · 인사이트가 읽는다.
create table if not exists public.todos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 200),
  status       text not null default 'open' check (status in ('open','done','dropped')),
  -- 처음 하려던 날 (바뀌지 않는다) · 지금 하려는 날
  origin_date  date not null,
  due_date     date not null,
  -- 끝낸 날 (기기 기준). 하려던 날과 다를 수 있다
  done_date    date,
  done_at      timestamptz,
  -- 분야: AI 가 붙이고 직접 고칠 수 있다 (src/lib/todo.ts TODO_CATEGORIES)
  category     text,
  important    boolean not null default false,
  sort_order   int not null default 0,
  -- TodoMove[] { from, to, on, reason }: 날짜를 옮긴 이력
  moves        jsonb not null default '[]'::jsonb check (jsonb_typeof(moves) = 'array'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint todos_done_valid check ((status = 'done') = (done_date is not null))
);
create index if not exists todos_user_due_idx on public.todos (user_id, due_date);
create index if not exists todos_user_open_idx on public.todos (user_id) where status = 'open';
alter table public.todos enable row level security;
create policy "todos: own" on public.todos
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- todo_insights: 할 일 돌아보기 (AI). 사용자마다 하나, 다시 정리하면 덮어쓴다
create table if not exists public.todo_insights (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  content_json  jsonb not null,
  model         text not null,
  todo_count    int not null default 0,
  source_sig    text not null,
  created_at    timestamptz not null default now()
);
alter table public.todo_insights enable row level security;
create policy "todo_insights: own" on public.todo_insights
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
