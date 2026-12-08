-- 중국어 회화 롤플레잉: 연습 한 번이 한 행. 대화(messages)는 한 번에 통째로 읽고 쓰므로 jsonb 배열.
-- 소리(녹음·합성 음성)는 저장하지 않고 글자만 남긴다.
create table if not exists public.talk_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  level        text not null check (level in ('beginner', 'intermediate', 'advanced')),
  source       text not null check (source in ('preset', 'custom', 'vocab')),
  preset_id    text,
  -- 제목·장면·역할·상대 성별·미션·써 볼 단어
  scenario     jsonb not null,
  -- 미리 보는 표현
  expressions  jsonb not null default '[]'::jsonb,
  messages     jsonb not null default '[]'::jsonb,
  goals_done   int[] not null default '{}',
  user_turns   int not null default 0,
  hints_used   int not null default 0,
  status       text not null default 'active' check (status in ('active', 'ended')),
  feedback     jsonb,
  model        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  ended_at     timestamptz
);

create index if not exists talk_sessions_user_idx on public.talk_sessions (user_id, created_at desc);

alter table public.talk_sessions enable row level security;
drop policy if exists "talk_sessions: own" on public.talk_sessions;
create policy "talk_sessions: own" on public.talk_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
