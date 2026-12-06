-- 대시보드의 '감정 분포'(주간 감정 요인 AI)와 '스트레스·평온 상위 요인'(30일 요인 AI) 카드를 없앴다 (2026-12-06).
-- 화면·API·AI 함수는 53d1d96 에서 지웠고, 그 배포가 올라간 뒤 저장해 둔 분석 테이블도 지운다.
-- 되돌릴 수 없다 (0007_factor_insights.sql · 0008_emotion_insights.sql 로 빈 테이블만 다시 만들 수 있음).
drop table if exists public.emotion_insights;
drop table if exists public.factor_insights;
