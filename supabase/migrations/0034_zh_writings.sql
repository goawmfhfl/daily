-- ───────── zh_writings: 내가 쓴 중국어 첨삭 (docs/zh-writing.md) ─────────
-- 머릿속 생각을 중국어로 자유롭게 쓰면 AI 선생님이 고쳐 준다. 내 글 하나와 그 첨삭 결과를 함께 둔다.
create table if not exists public.zh_writings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  body        text not null,
  -- 하고 싶었던 말 (한국어, 선택)
  intent_ko   text,
  -- ZhFeedback (src/lib/types.ts)
  feedback    jsonb not null,
  model       text not null,
  created_at  timestamptz not null default now()
);
create index if not exists zh_writings_user_created_idx on public.zh_writings (user_id, created_at desc);
alter table public.zh_writings enable row level security;
create policy "zh_writings: own" on public.zh_writings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
