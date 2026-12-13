-- ───────── today_messages: "오늘의 나" (docs/today-message.md) ─────────
-- 하루 첫 방문 때, 쌓인 기록에서 오늘(요일·시간대)에 반복되던 패턴을 읽어
-- 오늘 주의할 행동과 해 볼 행동을 근거와 함께 만든다. 하루에 한 번 만들고 저장해 둔다 (다시 분석하면 덮어쓴다).
create table if not exists public.today_messages (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  target_date   date not null,
  content_json  jsonb not null,
  model         text not null,
  entry_count   int not null default 0,
  created_at    timestamptz not null default now(),
  unique (user_id, target_date)
);
alter table public.today_messages enable row level security;
create policy "today_messages: own" on public.today_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
