-- ───────── 도서관: 책 · 구절과 생각 · 독후감 · AI 인사이트 정리 ─────────

create table if not exists public.books (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  title             text not null check (char_length(title) between 1 and 200),
  author            text not null default '' check (char_length(author) <= 200),
  status            text not null default 'reading' check (status in ('want','reading','done')),
  started_on        date,
  finished_on       date,
  -- Storage book-covers/{user_id}/… (비공개). null 이면 글자 표지
  cover_path        text,
  review            text not null default '' check (char_length(review) <= 20000),
  review_updated_at timestamptz,
  -- AI 인사이트 정리 { headline, insights[{ note_id, quote, page, title, insight, apply }], themes[], question }
  insight           jsonb,
  insight_at        timestamptz,
  insight_model     text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists books_user_idx on public.books (user_id, updated_at desc);
alter table public.books enable row level security;
create policy "books: own" on public.books
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create trigger books_updated_at before update on public.books
  for each row execute function public.set_updated_at();

-- 인상 깊었던 구절과 그 구절에 대한 내 생각
create table if not exists public.book_notes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  book_id     uuid not null references public.books(id) on delete cascade,
  quote       text not null check (char_length(quote) between 1 and 4000),
  thought     text not null default '' check (char_length(thought) <= 8000),
  -- "123", "123-124", "3장" 처럼 자유롭게
  page        text not null default '' check (char_length(page) <= 20),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists book_notes_user_idx on public.book_notes (user_id, created_at desc);
create index if not exists book_notes_book_idx on public.book_notes (book_id);
alter table public.book_notes enable row level security;
create policy "book_notes: own" on public.book_notes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create trigger book_notes_updated_at before update on public.book_notes
  for each row execute function public.set_updated_at();

-- 표지 이미지: 비공개 버킷, 본인 폴더({user_id}/…)만
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-covers', 'book-covers', false, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "book-covers: own read" on storage.objects
  for select to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "book-covers: own insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "book-covers: own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "book-covers: own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'book-covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
