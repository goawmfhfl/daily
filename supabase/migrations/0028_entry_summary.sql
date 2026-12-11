-- 기록 핵심 요약: 저장할 때 AI 가 만든 제목 한 줄과 요점 몇 개 ({ "title": text, "points": [text] }).
-- 다시 볼 때 무슨 내용이었는지 바로 떠오르게 한다. 본문을 고치면 다시 만들고, 위기 표시 기록은 만들지 않는다.
alter table public.entries add column if not exists summary jsonb;

-- updated_at 은 "기록이 바뀐 시각"이다. 감정 요인 지문(factorSig)이 updated_at 을 쓰므로,
-- 요약을 붙이거나 폴더를 옮기는 것만으로 바뀌면 멀쩡한 기록의 요인을 다시 뽑게 된다.
create or replace function public.set_entry_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if (to_jsonb(new) - 'summary' - 'folder_id' - 'updated_at')
     is distinct from (to_jsonb(old) - 'summary' - 'folder_id' - 'updated_at') then
    new.updated_at = now();
  end if;
  return new;
end $$;

drop trigger if exists entries_updated_at on public.entries;
create trigger entries_updated_at before update on public.entries
  for each row execute function public.set_entry_updated_at();
