-- ───────── 쌓이는 행동 지침 (docs/behavior-guidelines.md) ─────────
-- 리포트마다 나오는 권하는/피해야 할 행동을 리포트를 만들 때마다 고쳐 쓰는 하나의 지침 목록으로 쌓는다.
-- 확인 횟수 · 반대 근거 · 놓친 리포트 수는 저장하지 않고 guideline_events 에서 센다 (리포트를 지워도 어긋나지 않게).

-- behavior_guidelines: 지침 하나가 한 행. action 은 지금 문구 (리포트가 다듬을 때마다 바뀐다)
create table if not exists public.behavior_guidelines (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  kind            text not null check (kind in ('do','avoid')),
  action          text not null,
  why             text not null default '',
  status          text not null default 'active' check (status in ('active','retired')),
  retired_reason  text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists behavior_guidelines_user_idx on public.behavior_guidelines (user_id, status);
alter table public.behavior_guidelines enable row level security;
create policy "behavior_guidelines: own" on public.behavior_guidelines
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- guideline_events: 리포트 하나가 지침 하나에 남긴 판단. 리포트를 지우면 함께 지워진다.
-- action 은 그때의 문구, 기간은 리포트에서 옮겨 둔다 (화면에서 리포트를 따로 읽지 않으려고)
create table if not exists public.guideline_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  guideline_id  uuid not null references public.behavior_guidelines(id) on delete cascade,
  report_id     uuid not null references public.reports(id) on delete cascade,
  change        text not null check (change in ('new','confirmed','contradicted','retired','revived')),
  action        text not null,
  note          text not null default '',
  period_start  date not null,
  period_end    date not null,
  created_at    timestamptz not null default now(),
  unique (guideline_id, report_id)
);
create index if not exists guideline_events_user_idx on public.guideline_events (user_id);
create index if not exists guideline_events_report_idx on public.guideline_events (report_id);
alter table public.guideline_events enable row level security;
create policy "guideline_events: own" on public.guideline_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- guideline_runs: 지침에 반영한 리포트. 한 리포트는 한 번만 반영한다
create table if not exists public.guideline_runs (
  report_id     uuid primary key references public.reports(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  source        text not null check (source in ('report','rebuild')),
  period_start  date not null,
  period_end    date not null,
  created_at    timestamptz not null default now()
);
create index if not exists guideline_runs_user_idx on public.guideline_runs (user_id);
alter table public.guideline_runs enable row level security;
create policy "guideline_runs: own" on public.guideline_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
