-- ───────── 꿈 만다라트 ─────────
-- 가운데 꿈 → 카테고리 8칸 → 카테고리마다 실천 칸 8개. 진척은 코드가 센다. (docs/dream-mandalart.md)
-- 바꾼 칸·카테고리는 지우지 않고 archived_at 을 남겨 지난 기간 진척이 흔들리지 않게 한다.
-- position: 0~7 은 왼쪽 위부터 시계 방향. 100~107 은 자리를 맞바꾸는 동안(dream_move) 잠깐 쓰는 값.

-- dream_boards: 만다라트 판. 쓰는 판은 하나, 새 판을 시작하면 옛 판은 보관.
create table if not exists public.dream_boards (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  dream        text not null default '' check (char_length(dream) <= 200),
  note         text check (note is null or char_length(note) <= 2000),
  started_on   date not null default ((now() at time zone 'Asia/Seoul')::date),
  archived_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists dream_boards_one_active
  on public.dream_boards (user_id) where archived_at is null;
create trigger dream_boards_updated_at before update on public.dream_boards
  for each row execute function public.set_updated_at();
alter table public.dream_boards enable row level security;
create policy "dream_boards: own" on public.dream_boards
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_categories: 가운데 블록의 8자리
create table if not exists public.dream_categories (
  id           uuid primary key default gen_random_uuid(),
  board_id     uuid not null references public.dream_boards(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  position     smallint not null check (position between 0 and 7 or position between 100 and 107),
  name         text not null check (char_length(name) between 1 and 20),
  emoji        text check (emoji is null or char_length(emoji) <= 16),
  color        text check (color is null or char_length(color) <= 20),
  vision       text check (vision is null or char_length(vision) <= 120),
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists dream_categories_slot
  on public.dream_categories (board_id, position) where archived_at is null;
create index if not exists dream_categories_user_idx on public.dream_categories (user_id);
alter table public.dream_categories enable row level security;
create policy "dream_categories: own" on public.dream_categories
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_cells: 실천 칸. 종류(kind)마다 쓰는 칼럼이 다르다.
--   habit  → habit_id (체크는 habit_checks 를 읽는다)
--   task   → due_on, done_on
--   number → unit, start_value, target_value, measure, due_on (값은 dream_logs)
-- 지속활동을 지우면 habit_id 만 비고 칸은 남는다. 그래서 "habit 이면 habit_id 필수" 제약은 두지 않는다
-- (두면 on delete set null 이 그 제약에 걸려 지속활동을 지울 수 없게 된다).
create table if not exists public.dream_cells (
  id            uuid primary key default gen_random_uuid(),
  category_id   uuid not null references public.dream_categories(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  position      smallint not null check (position between 0 and 7 or position between 100 and 107),
  title         text not null check (char_length(title) between 1 and 40),
  kind          text not null default 'note' check (kind in ('note','habit','task','number')),
  note          text check (note is null or char_length(note) <= 500),
  habit_id      uuid references public.habits(id) on delete set null,
  due_on        date,
  done_on       date,
  unit          text check (unit is null or char_length(unit) <= 10),
  start_value   numeric,
  target_value  numeric,
  measure       text check (measure is null or measure in ('sum','latest')),
  archived_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint dream_cells_number_fields
    check (kind <> 'number' or (target_value is not null and measure is not null))
);
create unique index if not exists dream_cells_slot
  on public.dream_cells (category_id, position) where archived_at is null;
create unique index if not exists dream_cells_one_habit
  on public.dream_cells (habit_id) where habit_id is not null and archived_at is null;
create index if not exists dream_cells_user_idx on public.dream_cells (user_id);
create trigger dream_cells_updated_at before update on public.dream_cells
  for each row execute function public.set_updated_at();
alter table public.dream_cells enable row level security;
create policy "dream_cells: own" on public.dream_cells
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_logs: 칸에 남긴 기록. 숫자 칸은 값, 모든 칸은 한 줄 메모.
-- 둘 중 하나는 있어야 한다. 값이 있으면 진척에, 메모만 있으면 "마지막 움직임"에만 들어간다.
create table if not exists public.dream_logs (
  id          uuid primary key default gen_random_uuid(),
  cell_id     uuid not null references public.dream_cells(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  log_date    date not null,
  value       numeric,
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  constraint dream_logs_something check (value is not null or note is not null)
);
create index if not exists dream_logs_user_date_idx on public.dream_logs (user_id, log_date desc);
create index if not exists dream_logs_cell_idx on public.dream_logs (cell_id);
alter table public.dream_logs enable row level security;
create policy "dream_logs: own" on public.dream_logs
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_reviews: 주·월 돌아보기. 주는 월요일, 월은 1일.
-- 주 행: focus_cell_ids = 그 주에 집중할 칸 (지난주 돌아보기에서 고름), note = 그 주를 돌아본 한 줄.
-- 월 행: scores = { "<category_id>": 1~10 }, notes = { "<category_id>": "한 줄" }, note = 전체 한 줄,
--        story = AI 가 쓴 이달 이야기, story_sig = 그때 입력의 지문 (바뀌면 "새로 반영해 다시 쓰기").
create table if not exists public.dream_reviews (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  board_id        uuid not null references public.dream_boards(id) on delete cascade,
  period          text not null check (period in ('week','month')),
  period_start    date not null,
  focus_cell_ids  uuid[] not null default '{}' check (cardinality(focus_cell_ids) <= 3),
  scores          jsonb not null default '{}',
  notes           jsonb not null default '{}',
  note            text check (note is null or char_length(note) <= 500),
  story           jsonb,
  story_model     text,
  story_sig       text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, board_id, period, period_start)
);
create trigger dream_reviews_updated_at before update on public.dream_reviews
  for each row execute function public.set_updated_at();
alter table public.dream_reviews enable row level security;
create policy "dream_reviews: own" on public.dream_reviews
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_cell_factors: 실천 칸 ↔ 감정 요인 사전 (이 실천에서 느낀 감정을 보려고)
create table if not exists public.dream_cell_factors (
  cell_id     uuid not null references public.dream_cells(id) on delete cascade,
  entity_id   uuid not null references public.factor_entities(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (cell_id, entity_id)
);
create index if not exists dream_cell_factors_user_idx on public.dream_cell_factors (user_id);
alter table public.dream_cell_factors enable row level security;
create policy "dream_cell_factors: own" on public.dream_cell_factors
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- dream_move: 카테고리·칸 자리를 한 번에 맞바꾼다.
-- 자리 유니크 인덱스는 문장 안에서도 행마다 검사하므로, 옮길 행을 100+자리로 비켜 두었다가 내린다.
-- security invoker 라 RLS 가 그대로 걸린다 (남의 행은 보이지도 바뀌지도 않는다).
create or replace function public.dream_move(p_kind text, p_ids uuid[], p_positions smallint[])
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  if cardinality(p_ids) <> cardinality(p_positions) then
    raise exception 'ids and positions differ in length';
  end if;
  if p_kind = 'category' then
    update public.dream_categories c set position = 100 + p.pos
      from unnest(p_ids, p_positions) as p(id, pos) where c.id = p.id;
    update public.dream_categories set position = position - 100
      where id = any(p_ids) and position >= 100;
  elsif p_kind = 'cell' then
    update public.dream_cells c set position = 100 + p.pos
      from unnest(p_ids, p_positions) as p(id, pos) where c.id = p.id;
    update public.dream_cells set position = position - 100
      where id = any(p_ids) and position >= 100;
  else
    raise exception 'unknown kind %', p_kind;
  end if;
end;
$$;
revoke execute on function public.dream_move(text, uuid[], smallint[]) from public, anon;
grant execute on function public.dream_move(text, uuid[], smallint[]) to authenticated;
