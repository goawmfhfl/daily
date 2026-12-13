-- ───────── HSK 쓰기 ─────────
-- 문제(제시문 · 그림 · 모범답안)는 독해 · 듣기와 같은 hsk_sets 풀에 section = 'writing' 으로 둔다.
-- passage 는 중국어 제시문, translation_ko 는 그 해석, blanks 는 [] (보기가 없다).
-- topic 에는 주제 대신 교재 유형 이름을 둔다 (1부분 목표·선의 / 뜻밖의 문제, 2부분 경험·인물 / 견해).
alter table public.hsk_sets drop constraint if exists hsk_sets_section_check;
alter table public.hsk_sets add constraint hsk_sets_section_check
  check (section in ('reading', 'listening', 'writing'));

-- 쓰기 문제: { kind, type, prompt, prompt_ko, min_chars, points[], image, expressions[], outline[],
--             model_answer, model_answer_ko, words[], gist_ko, subject_ko }
-- 1부분 그림은 Storage hsk-images/{user_id}/{set_id}/panels.jpg (네 칸 한 장)
alter table public.hsk_sets add column if not exists writing jsonb;

-- 쓴 글과 AI 채점. 객관식이 아니라 hsk_attempts · hsk_wrong 대신 따로 둔다
create table if not exists public.hsk_essays (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  set_id        uuid not null references public.hsk_sets(id) on delete cascade,
  mode          text not null default 'first' check (mode in ('first', 'retry')),
  body          text not null,
  -- 공백을 뺀 글자 수 (문장부호 포함, 원고지 칸 기준)
  chars         integer not null,
  duration_sec  integer,
  -- 쓰는 동안 '표현 힌트'를 열었는지
  used_hint     boolean not null default false,
  -- 0~100 (내용 40 · 구성 20 · 어휘 · 문법 30 · 분량 10)
  score         smallint not null check (score between 0 and 100),
  -- { scores, comments, summary_ko, points[], corrections[], good[], revised }
  grading       jsonb not null,
  model         text,
  created_at    timestamptz not null default now()
);
create index if not exists hsk_essays_user_idx on public.hsk_essays (user_id, created_at desc);
create index if not exists hsk_essays_set_idx on public.hsk_essays (set_id);
alter table public.hsk_essays enable row level security;
create policy "hsk_essays: own" on public.hsk_essays
  for all using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hsk-images', 'hsk-images', false, 2097152, array['image/jpeg', 'image/webp', 'image/png'])
on conflict (id) do nothing;

create policy "hsk-images: own read" on storage.objects
  for select to authenticated
  using (bucket_id = 'hsk-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-images: own insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'hsk-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-images: own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'hsk-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-images: own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'hsk-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
