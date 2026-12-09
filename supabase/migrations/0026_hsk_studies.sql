-- HSK 독해 지문을 문장별로 공부하기: 문장마다 단어 분절 · 병음 · 단어 뜻 · 한국어 해석.
-- 채점 화면에서 처음 열 때 한 번 만들어 세트마다 하나 저장한다 (hsk_sets 를 select * 하는 목록이 무거워지지 않게 따로 둔다).
create table if not exists public.hsk_studies (
  set_id      uuid primary key references public.hsk_sets(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  -- [{ from, to, segments: [{hanzi, pinyin, ko}], ko }] — from/to 는 정답을 채운(밑줄 표시를 뺀) 지문 안 위치
  sentences   jsonb not null,
  model       text not null,
  created_at  timestamptz not null default now()
);
alter table public.hsk_studies enable row level security;
drop policy if exists "hsk_studies: own" on public.hsk_studies;
create policy "hsk_studies: own" on public.hsk_studies
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
