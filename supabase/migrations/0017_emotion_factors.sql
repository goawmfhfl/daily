-- ───────── 감정 요인: 타임라인 인사이트 ─────────
-- 기록마다 "무엇 때문에 그 감정을 느꼈는지"(요인)를 AI 로 한 번 뽑아 쌓아 두고,
-- 타임라인에서 주·월 단위로 감정별 요인을 센다. 세기는 코드가, 읽기는 AI 가 한다. (docs/emotion-timeline.md)

-- factor_entities: 요인 사전. 사용자마다 "같은 것"을 한 이름으로 묶어 몇 주·몇 달에 걸쳐 셀 수 있게 한다.
create table if not exists public.factor_entities (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('person','situation','activity','place','thought','body')),
  name         text not null,
  aliases      text[] not null default '{}',
  hidden       boolean not null default false,
  merged_into  uuid references public.factor_entities(id) on delete set null,
  created_at   timestamptz not null default now(),
  unique (user_id, kind, name)
);
alter table public.factor_entities enable row level security;
create policy "factor_entities: own" on public.factor_entities
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- entry_factors: 기록 하나 · 감정 하나 · 요인 하나가 한 행. 기록을 지우면 함께 지워진다.
-- entry_date 는 두지 않는다: 기록 날짜를 바꿀 수 있어서 따로 두면 어긋난다 (entries 에서 읽는다).
create table if not exists public.entry_factors (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  entry_id    uuid not null references public.entries(id) on delete cascade,
  entity_id   uuid not null references public.factor_entities(id) on delete cascade,
  emotion     text not null check (emotion in ('기쁨','평온','불안','무기력','분노','슬픔')),
  label       text not null,
  quote       text not null,
  created_at  timestamptz not null default now(),
  unique (entry_id, entity_id, emotion)
);
create index if not exists entry_factors_user_idx on public.entry_factors (user_id);
create index if not exists entry_factors_entity_idx on public.entry_factors (entity_id);
alter table public.entry_factors enable row level security;
create policy "entry_factors: own" on public.entry_factors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- entry_factor_runs: 기록별 뽑기 상태.
-- entries 에 칼럼을 두면 updated_at 트리거가 돌아 주간 감정 분석 등이 "기록이 바뀜"으로 잘못 본다.
-- source_sig(기록 수정 시각 + 감정 태그 + 프롬프트 버전)가 달라지면 다시 뽑는다.
create table if not exists public.entry_factor_runs (
  entry_id    uuid primary key references public.entries(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  source_sig  text not null,
  status      text not null check (status in ('done','empty','failed')),
  attempts    smallint not null default 1,
  model       text,
  error       text,
  updated_at  timestamptz not null default now()
);
create index if not exists entry_factor_runs_user_idx on public.entry_factor_runs (user_id);
alter table public.entry_factor_runs enable row level security;
create policy "entry_factor_runs: own" on public.entry_factor_runs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- period_insights: 주·월 이야기 (AI). 그 기간 요인이 바뀌면(source_sig) 다시 쓸 수 있다.
create table if not exists public.period_insights (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  period        text not null check (period in ('week','month')),
  period_start  date not null,
  content_json  jsonb not null,
  model         text not null,
  entry_count   int not null default 0,
  source_sig    text not null,
  created_at    timestamptz not null default now(),
  unique (user_id, period, period_start)
);
alter table public.period_insights enable row level security;
create policy "period_insights: own" on public.period_insights
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
