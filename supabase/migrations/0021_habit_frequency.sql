-- 지속활동을 "요일" 대신 "기간마다 몇 번"으로도 정한다 (주 2회 · 월 1회 · 연 6회).
-- period 와 target 은 함께 비어 있거나(요일 활동) 함께 있다(횟수 활동).
-- 횟수 활동이면 weekdays 는 쓰지 않는다 (요일로 되돌릴 때를 위해 그대로 둔다).
alter table public.habits
  add column if not exists period text,
  add column if not exists target smallint;

alter table public.habits
  drop constraint if exists habits_frequency_valid;

alter table public.habits
  add constraint habits_frequency_valid check (
    (period is null and target is null)
    or (
      period is not null
      and target is not null
      and period in ('week', 'month', 'year')
      and target >= 1
      and target <= case period when 'week' then 7 when 'month' then 31 else 366 end
    )
  );
