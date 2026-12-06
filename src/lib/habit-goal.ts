import { addDays, differenceInCalendarDays, endOfMonth, endOfWeek, endOfYear, format, parseISO, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import { habitDaysBetween, weekdaysLabel } from "@/lib/utils";
import type { HabitPeriod, HabitRow } from "@/lib/types";

/*
 * 지속활동 일정은 두 가지.
 *  - 요일 활동: 정한 요일마다 한다 (매일 · 월·수·금).
 *  - 횟수 활동: 기간마다 몇 번 하면 된다 (주 2회 · 월 1회 · 연 6회). 어느 날 할지는 정하지 않는다.
 * 주는 월요일부터 (weekStartKey 와 같게).
 */

export const HABIT_PERIODS: HabitPeriod[] = ["week", "month", "year"];
/** "주 2회" 의 "주" */
export const PERIOD_UNIT: Record<HabitPeriod, string> = { week: "주", month: "월", year: "연" };
/** 오늘이 든 기간 이름 */
export const PERIOD_THIS: Record<HabitPeriod, string> = { week: "이번 주", month: "이번 달", year: "올해" };
/** 한 기간에 정할 수 있는 최대 횟수 (DB habits_frequency_valid 와 같게) */
export const PERIOD_MAX: Record<HabitPeriod, number> = { week: 7, month: 31, year: 366 };
/** 진척을 볼 기본 구간 (일). 기간이 길수록 길게 본다 */
export const PERIOD_WINDOW: Record<HabitPeriod, number> = { week: 28, month: 91, year: 365 };
export const PERIOD_WINDOW_LABEL: Record<HabitPeriod, string> = { week: "최근 4주", month: "최근 3달", year: "최근 1년" };

export type HabitSchedule = Pick<HabitRow, "weekdays" | "period" | "target">;
type CountSchedule = { period: HabitPeriod; target: number };

/** 횟수 활동인지 (period·target 이 함께 있다) */
export function isCountHabit<T extends Partial<HabitSchedule>>(h: T): h is T & CountSchedule {
  return !!h.period && !!h.target;
}

/** "주 2회" / "월·수·금" / "매일" */
export function scheduleLabel(h: Partial<HabitSchedule>) {
  return isCountHabit(h) ? `${PERIOD_UNIT[h.period]} ${h.target}회` : weekdaysLabel(h.weekdays);
}

const key = (d: Date) => format(d, "yyyy-MM-dd");
const span = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from)) + 1;

/** 그 날짜가 든 주(월~일)·달·해의 첫날과 마지막 날 */
export function periodBounds(period: HabitPeriod, dateKey: string) {
  const d = parseISO(dateKey);
  if (period === "week") return { start: key(startOfWeek(d, { weekStartsOn: 1 })), end: key(endOfWeek(d, { weekStartsOn: 1 })) };
  if (period === "month") return { start: key(startOfMonth(d)), end: key(endOfMonth(d)) };
  return { start: key(startOfYear(d)), end: key(endOfYear(d)) };
}

/** "이번 주" / "11/24 주" · "이번 달" / "11월" · "올해" / "2025년" */
export function periodName(period: HabitPeriod, dateKey: string, today: string) {
  const start = periodBounds(period, dateKey).start;
  if (start === periodBounds(period, today).start) return PERIOD_THIS[period];
  if (period === "week") return `${format(parseISO(start), "M/d")} 주`;
  if (period === "month") return start.slice(0, 4) === today.slice(0, 4) ? `${Number(start.slice(5, 7))}월` : `${start.slice(0, 4)}년 ${Number(start.slice(5, 7))}월`;
  return `${start.slice(0, 4)}년`;
}

/** from~to(포함) 안에 체크한 날 수 */
export function countBetween(checks: Iterable<string> | undefined, from: string, to: string) {
  let n = 0;
  for (const d of checks ?? []) if (d >= from && d <= to) n++;
  return n;
}

/** 활동을 시작한 기간은 남은 날짜 비율로 목표를 줄인다 (주 3회를 토요일에 시작하면 그 주는 1번) */
export const PERIOD_START_NOTE: Record<HabitPeriod, string> = { week: "시작한 주라", month: "시작한 달이라", year: "시작한 해라" };

/** 기간 [ps, pe] 중 from 부터 남은 날짜만큼 줄인 목표. 하루라도 남으면 1번 이상 */
function scaledTarget(target: number, ps: string, pe: string, from: string) {
  return from <= ps ? target : Math.ceil((target * span(from, pe)) / span(ps, pe));
}

/**
 * 그 날짜가 든 기간에 몇 번 했는지: "이번 주 1/2".
 * 활동을 시작한 기간이면 목표를 줄여 보여 준다 (partial). habitTally 와 같은 셈.
 */
export function periodProgress(
  h: Pick<HabitRow, "started_at"> & CountSchedule,
  checks: Iterable<string> | undefined,
  dateKey: string,
  today: string,
) {
  const { start, end } = periodBounds(h.period, dateKey);
  const from = start < h.started_at ? h.started_at : start;
  const count = countBetween(checks, from, end);
  const target = scaledTarget(h.target, start, end, from);
  const name = periodName(h.period, dateKey, today);
  return {
    start,
    end,
    count,
    target,
    partial: target !== h.target,
    met: count >= target,
    name,
    label: `${name} ${count}/${target}`,
    note: target !== h.target ? `${PERIOD_START_NOTE[h.period]} ${target}번` : "",
  };
}

/**
 * from~to 동안 해야 했던 만큼(due)과 한 만큼(hit). 활동 시작일 전은 세지 않는다.
 *  - 요일 활동: 그 요일 날짜마다 1. to 가 오늘이고 아직 체크 전이면 오늘은 뺀다.
 *  - 횟수 활동: 구간에 걸친 기간마다 목표 횟수 (넘친 횟수는 목표까지만).
 *    앞이 잘린 기간(활동 시작일 · 구간 시작)은 목표를 남은 날짜 비율로 줄인다.
 *    to 에 아직 끝나지 않은 기간은 목표를 채웠을 때만 센다 (남은 날에 할 수 있으니 못 했다고 하지 않는다).
 *    그래서 from~to 밖의 체크 없이도 계산된다.
 * periods: 센 기간 수 (요일 활동은 센 날 수)
 */
export function habitTally(
  habit: Pick<HabitRow, "started_at"> & HabitSchedule,
  checks: Set<string> | undefined,
  from: string,
  to: string,
  today?: string,
) {
  const start = from > habit.started_at ? from : habit.started_at;
  if (start > to) return { due: 0, hit: 0, periods: 0 };
  if (!isCountHabit(habit)) {
    let days = habitDaysBetween(habit, start, to);
    if (to === today && !checks?.has(today)) days = days.filter((d) => d !== today);
    const hit = days.filter((d) => checks?.has(d)).length;
    return { due: days.length, hit, periods: days.length };
  }
  let due = 0;
  let hit = 0;
  let periods = 0;
  let ps = periodBounds(habit.period, start).start;
  while (ps <= to) {
    const pe = periodBounds(habit.period, ps).end;
    const a = ps < start ? start : ps;
    const b = pe > to ? to : pe;
    const target = scaledTarget(habit.target, ps, pe, a);
    const count = Math.min(countBetween(checks, a, b), target);
    if (pe <= to || count >= target) {
      due += target;
      hit += count;
      periods++;
    }
    ps = key(addDays(parseISO(pe), 1));
  }
  return { due, hit, periods };
}
