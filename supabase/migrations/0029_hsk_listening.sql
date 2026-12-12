-- ───────── HSK 듣기 ─────────
-- 독해와 같은 세트 · 풀이 · 오답노트 테이블을 쓰고 section 으로 나눈다 (기존 행은 모두 독해).
alter table public.hsk_sets add column if not exists section text not null default 'reading'
  check (section in ('reading', 'listening'));

-- 듣기 대본: { groups: [{ nos, intro, lines: [{ speaker, text }], ko[] }], voices, tts_model }
-- 음성은 문장마다 Storage hsk-audio/{user_id}/{set_id}/{clip}.mp3 (만들 때 미리, 빠진 건 처음 들을 때)
alter table public.hsk_sets add column if not exists script jsonb;

drop index if exists public.hsk_sets_pool_idx;
create index if not exists hsk_sets_pool_idx on public.hsk_sets (user_id, section, level, part, served_at, created_at);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hsk-audio', 'hsk-audio', false, 1048576, array['audio/mpeg'])
on conflict (id) do nothing;

create policy "hsk-audio: own read" on storage.objects
  for select to authenticated
  using (bucket_id = 'hsk-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-audio: own insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'hsk-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-audio: own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'hsk-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "hsk-audio: own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'hsk-audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
