-- ───────── HSK 말하기 (타이핑으로 답하기) ─────────
-- 문제는 hsk_sets 풀에 section = 'speaking' 으로 (한 세트 = 한 문제), topic 에 교재 유형 이름.
--   1부분 듣고 나의 말로 설명하기: passage = 들려주는 지문, script = 음성 (듣기와 같은 hsk-audio), speaking = 핵심 · 모범답변
--   2부분 사진 보고 말하기: 사진 세 장을 위아래로 한 장에 (hsk-images/{user_id}/{set_id}/panels.jpg)
--   3부분 질문에 대답하기: passage = 질문
alter table public.hsk_sets drop constraint if exists hsk_sets_section_check;
alter table public.hsk_sets add constraint hsk_sets_section_check
  check (section in ('reading', 'listening', 'writing', 'speaking'));

-- { kind, type, prompt, prompt_ko, prep_sec, answer_sec, min_chars, points[], image, title_zh, hero_zh,
--   expressions[], outline[], model_answer, model_answer_ko, words[], gist_ko, subject_ko }
alter table public.hsk_sets add column if not exists speaking jsonb;

-- 말하기 답도 hsk_essays 에 (채점 모양이 같다). 준비 시간에 쓴 메모 · 준비에 쓴 시간 · 음성을 다시 들은 횟수
alter table public.hsk_essays add column if not exists memo text;
alter table public.hsk_essays add column if not exists prep_sec integer;
alter table public.hsk_essays add column if not exists replays smallint not null default 0;
