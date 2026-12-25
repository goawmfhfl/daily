-- 위험 감지 기능을 없애면서(e67eaaa) 더는 쓰지 않는 표시 칸을 지운다.
alter table public.entries drop column if exists risk_flag;
