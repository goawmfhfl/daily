-- 지속활동을 "못 했어요"로도 체크한다. 못 한 날도 한 줄 메모(왜 못 했는지)를 남길 수 있다.
-- missed 는 done 이 아닌 날이므로 지속률·연속 같은 셈(done 기준)은 그대로다.
-- 상태: done=true 했어요 / missed=true 못 했어요 / 둘 다 false 체크 안 함 (메모는 숨겨 둔다)
alter table public.habit_checks
  add column if not exists missed boolean not null default false;

alter table public.habit_checks drop constraint if exists habit_checks_done_or_missed;
alter table public.habit_checks add constraint habit_checks_done_or_missed
  check (not (done and missed));
