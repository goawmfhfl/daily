-- 단어 시험에서 틀린 횟수 ("모르겠어요" 포함, "맞은 걸로 할게요"로 바꾼 건 빼고).
-- 카드에서 스스로 "아직 / 다시 외우기"를 누른 건 세지 않는다.
-- 외운 정도(stage)와 달리 맞혀도 줄지 않는 기록이라, 자주 틀리는 단어를 골라 볼 수 있다.
alter table public.zh_vocab
  add column if not exists wrong_count integer not null default 0,
  add column if not exists last_wrong_at timestamptz;

alter table public.zh_vocab drop constraint if exists zh_vocab_wrong_count_valid;
alter table public.zh_vocab add constraint zh_vocab_wrong_count_valid check (wrong_count >= 0);
