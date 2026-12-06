import { differenceInCalendarDays, format, parseISO, addMonths, startOfMonth, endOfMonth } from "date-fns";
import { addDaysKey, habitDaysBetween, weekStartKey } from "@/lib/utils";
import { PERIOD_WINDOW, PERIOD_WINDOW_LABEL, habitTally, isCountHabit, periodProgress } from "@/lib/habit-goal";
import { HABIT_MIN_DUE, HABIT_WINDOW, STALL_DAYS, TREND_GAP } from "@/lib/dream";
import type {
  DreamCategoryRow,
  DreamCellRow,
  DreamData,
  DreamLogRow,
  DreamReviewRow,
  EntryWithTags,
  HabitCheckRow,
  HabitRow,
  PeriodKind,
} from "@/lib/types";

/**
 * 꿈 만다라트 진척 계산. 세기는 코드가 한다 (docs/dream-mandalart.md 4장).
 * 만다라트 칸·진척 탭·돌아보기·이야기 API 가 모두 이 파일을 쓴다 → 같은 기간이면 어디서 봐도 숫자가 같다.
 * 날짜는 모두 yyyy-MM-dd (한국 날짜).
 */

/* ───────── 날짜 ───────── */

/** timestamptz → 한국 날짜 */
export function kstDate(iso: string) {
  return new Date(new Date(iso).getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return differenceInCalendarDays(parseISO(to), parseISO(from));
}

const maxKey = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
const minKey = (a: string, b: string) => (a < b ? a : b);

export function monthStartKey(dateKey: string) {
  return format(startOfMonth(parseISO(dateKey)), "yyyy-MM-dd");
}
export function monthEndKey(monthStart: string) {
  return format(endOfMonth(parseISO(monthStart)), "yyyy-MM-dd");
}
export function shiftMonth(monthStart: string, n: number) {
  return format(addMonths(parseISO(monthStart), n), "yyyy-MM-dd");
}

/** 기간의 시작·끝 */
export function periodRange(kind: PeriodKind, start: string) {
  return { start, end: kind === "week" ? addDaysKey(start, 6) : monthEndKey(start) };
}
export function periodStart(kind: PeriodKind, dateKey: string) {
  return kind === "week" ? weekStartKey(dateKey) : monthStartKey(dateKey);
}
export function shiftDreamPeriod(kind: PeriodKind, start: string, n: number) {
  return kind === "week" ? addDaysKey(start, n * 7) : shiftMonth(start, n);
}

/** 그 기간(from~to)에 살아 있던 행인지: 만든 날 ≤ 끝, 보관한 날 > 시작 */
export function aliveIn(row: { created_at: string; archived_at: string | null }, from: string, to: string) {
  return kstDate(row.created_at) <= to && (!row.archived_at || kstDate(row.archived_at) > from);
}

/* ───────── 준비 ───────── */

export interface DreamCtx {
  today: string;
  habits: Map<string, HabitRow>;
  /** habit_id → 체크한 날짜 (done 만) */
  checks: Map<string, Set<string>>;
  /** cell_id → 기록 (날짜·만든 순) */
  logs: Map<string, DreamLogRow[]>;
}

export function buildCtx(
  data: Pick<DreamData, "logs">,
  habits: HabitRow[],
  checks: HabitCheckRow[],
  today: string,
): DreamCtx {
  const checkMap = new Map<string, Set<string>>();
  for (const c of checks) {
    if (!c.done) continue;
    const set = checkMap.get(c.habit_id) ?? new Set<string>();
    set.add(c.entry_date);
    checkMap.set(c.habit_id, set);
  }
  const logMap = new Map<string, DreamLogRow[]>();
  for (const l of data.logs) {
    const list = logMap.get(l.cell_id) ?? [];
    list.push(l);
    logMap.set(l.cell_id, list);
  }
  for (const list of logMap.values()) {
    list.sort((a, b) => (a.log_date !== b.log_date ? (a.log_date < b.log_date ? -1 : 1) : a.created_at < b.created_at ? -1 : 1));
  }
  return { today, habits: new Map(habits.map((h) => [h.id, h])), checks: checkMap, logs: logMap };
}

/* ───────── 칸 하나 ───────── */

export type CellStatus = "ok" | "paused" | "unlinked";
export type Pace = "ahead" | "on" | "behind" | "late";

export interface CellProgress {
  /** 0~1. 세지 않거나 아직 이르면 null */
  value: number | null;
  /** 카테고리 평균(꾸준함·도달)에 넣는지 */
  counts: boolean;
  /** 칸에 크게 보이는 값: "75%" · "2/3" · "끝냄" · "달성" */
  label: string;
  /** 작은 설명 */
  sub: string;
  status: CellStatus;
  done: boolean;
  overdue: boolean;
  pace: Pace | null;
  /** 반복: 해야 한 날 · 한 날 */
  due: number;
  hit: number;
  /** 숫자: 지금 값 (누적이면 합) */
  current: number | null;
  lastMoved: string | null;
}

const EMPTY: Omit<CellProgress, "lastMoved"> = {
  value: null,
  counts: false,
  label: "",
  sub: "",
  status: "ok",
  done: false,
  overdue: false,
  pace: null,
  due: 0,
  hit: 0,
  current: null,
};

const pctLabel = (v: number) => `${Math.round(v * 100)}%`;

/**
 * 반복 칸: asOf 까지 최근 days 일 동안 해야 했던 만큼과 한 만큼 (habitTally).
 * days 를 안 주면 요일 활동은 4주, 횟수 활동은 기간에 맞춰 (주 4주 · 월 3달 · 연 1년).
 */
export function habitWindow(habit: HabitRow, checks: Set<string> | undefined, asOf: string, today: string, days?: number) {
  const n = days ?? (isCountHabit(habit) ? PERIOD_WINDOW[habit.period] : HABIT_WINDOW);
  return habitTally(habit, checks, addDaysKey(asOf, -(n - 1)), asOf, today);
}

/** "최근 4주" · 횟수 활동은 기간에 맞춘 구간 이름 */
export function habitWindowLabel(habit: HabitRow) {
  return isCountHabit(habit) ? PERIOD_WINDOW_LABEL[habit.period] : "최근 4주";
}

/** 숫자 칸의 asOf 시점 값 */
export function numberValue(cell: DreamCellRow, logs: DreamLogRow[] | undefined, asOf: string) {
  const vals = (logs ?? []).filter((l) => l.value !== null && l.log_date <= asOf);
  if (cell.measure === "sum") {
    return (cell.start_value ?? 0) + vals.reduce((s, l) => s + Number(l.value), 0);
  }
  const last = vals[vals.length - 1];
  if (last) return Number(last.value);
  return cell.start_value ?? null;
}

/** 숫자 칸 진척 0~1 */
export function numberRatio(cell: DreamCellRow, current: number | null, logs: DreamLogRow[] | undefined) {
  const target = cell.target_value;
  if (target === null || current === null) return 0;
  if (cell.measure === "sum") return target === 0 ? 1 : Math.max(0, Math.min(1, current / target));
  const first = (logs ?? []).find((l) => l.value !== null);
  const start = cell.start_value ?? (first ? Number(first.value) : current);
  if (target === start) return current === target ? 1 : 0;
  return Math.max(0, Math.min(1, (current - start) / (target - start)));
}

export function cellLastMoved(cell: DreamCellRow, ctx: DreamCtx, asOf: string) {
  let last: string | null = null;
  if (cell.habit_id) {
    for (const d of ctx.checks.get(cell.habit_id) ?? []) if (d <= asOf) last = maxKey(last, d);
  }
  for (const l of ctx.logs.get(cell.id) ?? []) if (l.log_date <= asOf) last = maxKey(last, l.log_date);
  if (cell.done_on && cell.done_on <= asOf) last = maxKey(last, cell.done_on);
  return last;
}

/** 칸에 움직임이 있던 날짜 모두 */
export function cellMoveDates(cell: DreamCellRow, ctx: DreamCtx): string[] {
  const out = new Set<string>();
  if (cell.habit_id) for (const d of ctx.checks.get(cell.habit_id) ?? []) out.add(d);
  for (const l of ctx.logs.get(cell.id) ?? []) out.add(l.log_date);
  if (cell.done_on) out.add(cell.done_on);
  return [...out];
}

export function cellProgress(cell: DreamCellRow, ctx: DreamCtx, asOf: string = ctx.today): CellProgress {
  const lastMoved = cellLastMoved(cell, ctx, asOf);
  switch (cell.kind) {
    case "habit": {
      const habit = cell.habit_id ? ctx.habits.get(cell.habit_id) : undefined;
      if (!habit) return { ...EMPTY, status: "unlinked", sub: "이어진 활동 없음", lastMoved };
      const checks = ctx.checks.get(habit.id);
      const { due, hit, periods } = habitWindow(habit, checks, asOf, ctx.today);
      if (!habit.active) return { ...EMPTY, status: "paused", sub: "쉬는 중", due, hit, lastMoved };
      if (isCountHabit(habit)) {
        // 횟수 활동: 기간 두 번 넘게 쌓이면 비율, 그 전엔 이번 기간 횟수
        const cur = periodProgress(habit, checks, asOf, ctx.today);
        const enough = due >= HABIT_MIN_DUE || periods >= 2;
        return {
          ...EMPTY,
          value: enough ? hit / due : Math.min(1, cur.count / cur.target),
          counts: enough,
          label: enough ? pctLabel(hit / due) : `${cur.count}/${cur.target}`,
          sub: cur.partial ? `${cur.label} · ${cur.note}` : `${cur.label}${due ? ` · ${habitWindowLabel(habit)} ${hit}/${due}회` : ""}`,
          due,
          hit,
          lastMoved,
        };
      }
      const enough = due >= HABIT_MIN_DUE;
      return {
        ...EMPTY,
        value: due ? hit / due : null,
        counts: enough,
        label: enough ? pctLabel(hit / due) : due ? `${hit}/${due}` : "",
        sub: due ? `최근 4주 ${hit}/${due}` : "아직 해야 하는 날이 없어요",
        due,
        hit,
        lastMoved,
      };
    }
    case "task": {
      const done = !!cell.done_on && cell.done_on <= asOf;
      const overdue = !done && !!cell.due_on && cell.due_on < asOf;
      return {
        ...EMPTY,
        value: done ? 1 : 0,
        counts: true,
        done,
        overdue,
        label: done ? "끝냄" : "",
        sub: done ? `${shortDate(cell.done_on!)} 끝냄` : cell.due_on ? `${shortDate(cell.due_on)}까지` : "",
        lastMoved,
      };
    }
    case "number": {
      const logs = ctx.logs.get(cell.id);
      const current = numberValue(cell, logs, asOf);
      const ratio = numberRatio(cell, current, logs);
      const reached = ratio >= 1;
      let pace: Pace | null = null;
      if (cell.due_on && !reached) {
        const start = kstDate(cell.created_at);
        const total = daysBetween(start, cell.due_on);
        if (asOf > cell.due_on) pace = "late";
        else if (total > 0) {
          const expected = Math.max(0, Math.min(1, daysBetween(start, asOf) / total));
          const gap = ratio - expected;
          pace = gap >= 0.1 ? "ahead" : gap <= -0.1 ? "behind" : "on";
        }
      }
      const unit = cell.unit ?? "";
      return {
        ...EMPTY,
        value: ratio,
        counts: true,
        done: reached,
        overdue: pace === "late",
        pace,
        current,
        label: reached ? "달성" : pctLabel(ratio),
        sub: `${fmt(current)}${unit} / ${fmt(cell.target_value)}${unit}`,
        lastMoved,
      };
    }
    default:
      return { ...EMPTY, lastMoved };
  }
}

function fmt(n: number | null) {
  if (n === null) return "–";
  return (Math.round(n * 100) / 100).toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

function shortDate(key: string) {
  const d = parseISO(key);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/* ───────── 카테고리 ───────── */

export interface CategoryStats {
  /** 반복 칸들의 최근 4주 달성률 평균 (해당 칸이 없으면 null) */
  consistency: number | null;
  /** 한 번·숫자 칸 진척 평균 (해당 칸이 없으면 null) */
  reach: number | null;
  lastMoved: string | null;
  /** 셀 수 있는 칸(방향 제외)이 있는지 */
  countable: number;
  /** 멈춘 날 수 (멈춤이 아니면 null) */
  stalledDays: number | null;
  /** asOf 에 살아 있던 칸 */
  cells: DreamCellRow[];
  progress: Map<string, CellProgress>;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** asOf 에 살아 있던 칸 (오늘이면 보관하지 않은 칸) */
export function cellsAt(cells: DreamCellRow[], categoryId: string, asOf: string, today: string) {
  return cells
    .filter((c) => c.category_id === categoryId && (asOf >= today ? !c.archived_at : aliveIn(c, asOf, asOf)))
    .sort((a, b) => a.position - b.position);
}

export function categoryStats(cat: DreamCategoryRow, allCells: DreamCellRow[], ctx: DreamCtx, asOf: string = ctx.today): CategoryStats {
  const cells = cellsAt(allCells, cat.id, asOf, ctx.today);
  const progress = new Map<string, CellProgress>();
  const habitVals: number[] = [];
  const reachVals: number[] = [];
  let lastMoved: string | null = null;
  let countable = 0;
  let oldest: string | null = null;
  for (const c of cells) {
    const p = cellProgress(c, ctx, asOf);
    progress.set(c.id, p);
    lastMoved = maxKey(lastMoved, p.lastMoved);
    if (c.kind === "note" || p.status !== "ok") continue;
    countable++;
    const made = kstDate(c.created_at);
    oldest = oldest ? minKey(oldest, made) : made;
    if (!p.counts || p.value === null) continue;
    (c.kind === "habit" ? habitVals : reachVals).push(p.value);
  }
  let stalledDays: number | null = null;
  if (countable > 0 && oldest && daysBetween(oldest, asOf) >= 7) {
    const since = daysBetween(lastMoved ?? oldest, asOf);
    if (since >= STALL_DAYS) stalledDays = since;
  }
  return { consistency: avg(habitVals), reach: avg(reachVals), lastMoved, countable, stalledDays, cells, progress };
}

/** 지난 기간 대비: 차이가 기준을 넘을 때만 ↑ / ↓ */
export function trendOf(cur: number | null, prev: number | null): "up" | "down" | null {
  if (cur === null || prev === null) return null;
  if (cur - prev >= TREND_GAP) return "up";
  if (prev - cur >= TREND_GAP) return "down";
  return null;
}

/** 카테고리에서 움직임이 있던 날짜 (보관한 칸 포함) */
export function categoryMoveDates(catId: string, cells: DreamCellRow[], ctx: DreamCtx) {
  const out = new Set<string>();
  for (const c of cells) if (c.category_id === catId) for (const d of cellMoveDates(c, ctx)) out.add(d);
  return out;
}

/** 최근 n주 (월요일 시작) 주마다 움직인 날 수. 오래된 주부터 */
export function weeklyMoves(dates: Set<string>, today: string, weeks = 12) {
  const thisWeek = weekStartKey(today);
  const out: { start: string; days: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDaysKey(thisWeek, -7 * i);
    const end = addDaysKey(start, 6);
    let days = 0;
    for (const d of dates) if (d >= start && d <= end) days++;
    out.push({ start, days });
  }
  return out;
}

/* ───────── 돌아보기 ───────── */

export interface NumberChange {
  cell: DreamCellRow;
  before: number | null;
  after: number | null;
}

export interface PeriodCategoryRow {
  category: DreamCategoryRow;
  stats: CategoryStats;
  prev: CategoryStats;
  moveDays: number;
}

export interface DreamPeriodSummary {
  kind: PeriodKind;
  start: string;
  end: string;
  /** 진행 중인 기간이면 오늘, 끝난 기간이면 끝 */
  asOf: string;
  categories: PeriodCategoryRow[];
  movedCategories: number;
  /** 반복 칸: 해야 한 날 · 한 날 (이 기간) */
  habitDue: number;
  habitHit: number;
  tasksDone: DreamCellRow[];
  numbers: NumberChange[];
  stalled: PeriodCategoryRow[];
  /** 그 기간 움직인 날 수 (어느 카테고리든) */
  activeDays: number;
}

/** 쓰는 카테고리: 보관하지 않은 것, 자리 순 */
export function liveCategories(categories: DreamCategoryRow[]) {
  return categories.filter((c) => !c.archived_at).sort((a, b) => a.position - b.position);
}

export function periodSummary(
  data: Pick<DreamData, "categories" | "cells">,
  ctx: DreamCtx,
  kind: PeriodKind,
  start: string,
): DreamPeriodSummary {
  const { end } = periodRange(kind, start);
  const asOf = minKey(end, ctx.today);
  const prevStart = shiftDreamPeriod(kind, start, -1);
  const prevEnd = periodRange(kind, prevStart).end;
  const cats = data.categories
    .filter((c) => (asOf >= ctx.today ? !c.archived_at : aliveIn(c, asOf, asOf)))
    .sort((a, b) => a.position - b.position);
  const activeDays = new Set<string>();
  const rows: PeriodCategoryRow[] = cats.map((category) => {
    const dates = categoryMoveDates(category.id, data.cells, ctx);
    let moveDays = 0;
    for (const d of dates) {
      if (d >= start && d <= asOf) {
        moveDays++;
        activeDays.add(d);
      }
    }
    return {
      category,
      stats: categoryStats(category, data.cells, ctx, asOf),
      prev: categoryStats(category, data.cells, ctx, prevEnd),
      moveDays,
    };
  });

  let habitDue = 0;
  let habitHit = 0;
  const tasksDone: DreamCellRow[] = [];
  const numbers: NumberChange[] = [];
  const catIds = new Set(cats.map((c) => c.id));
  for (const cell of data.cells) {
    if (!catIds.has(cell.category_id) || !aliveIn(cell, start, asOf)) continue;
    if (cell.kind === "habit" && cell.habit_id) {
      const habit = ctx.habits.get(cell.habit_id);
      if (habit?.active) {
        const days = daysBetween(start, asOf) + 1;
        const w = habitWindow(habit, ctx.checks.get(habit.id), asOf, ctx.today, days);
        habitDue += w.due;
        habitHit += w.hit;
      }
    }
    if (cell.kind === "task" && cell.done_on && cell.done_on >= start && cell.done_on <= end) tasksDone.push(cell);
    if (cell.kind === "number") {
      const logs = ctx.logs.get(cell.id);
      if ((logs ?? []).some((l) => l.value !== null && l.log_date >= start && l.log_date <= asOf)) {
        numbers.push({ cell, before: numberValue(cell, logs, addDaysKey(start, -1)), after: numberValue(cell, logs, asOf) });
      }
    }
  }
  return {
    kind,
    start,
    end,
    asOf,
    categories: rows,
    movedCategories: rows.filter((r) => r.moveDays > 0).length,
    habitDue,
    habitHit,
    tasksDone,
    numbers,
    stalled: rows.filter((r) => r.stats.stalledDays !== null),
    activeDays: activeDays.size,
  };
}

/** 월 돌아보기 "칸 정리": 3주 넘게 0% 인 반복 칸, 기한 지난 한 번·숫자 칸 */
export function cellsToTidy(data: Pick<DreamData, "categories" | "cells">, ctx: DreamCtx) {
  const live = new Set(liveCategories(data.categories).map((c) => c.id));
  const out: { cell: DreamCellRow; reason: string }[] = [];
  for (const cell of data.cells) {
    if (cell.archived_at || !live.has(cell.category_id)) continue;
    if (cell.kind === "habit" && cell.habit_id) {
      const habit = ctx.habits.get(cell.habit_id);
      if (!habit?.active) continue;
      const oldEnough = daysBetween(kstDate(cell.created_at), ctx.today) >= 21;
      if (isCountHabit(habit)) {
        // 횟수 활동: 기본 구간에서 기간 두 번 넘게 지났는데 한 번도 안 했으면
        const w = habitWindow(habit, ctx.checks.get(habit.id), ctx.today, ctx.today);
        if (oldEnough && w.periods >= 2 && w.hit === 0) out.push({ cell, reason: `${habitWindowLabel(habit)} 한 번도 못 했어요` });
      } else {
        const w = habitWindow(habit, ctx.checks.get(habit.id), ctx.today, ctx.today, 21);
        if (w.due >= HABIT_MIN_DUE && w.hit === 0 && oldEnough) out.push({ cell, reason: "3주 동안 한 번도 못 했어요" });
      }
    }
    if (cell.kind === "task" && !cell.done_on && cell.due_on && cell.due_on < ctx.today) {
      out.push({ cell, reason: "기한이 지났어요" });
    }
    if (cell.kind === "number" && cell.due_on && cell.due_on < ctx.today) {
      const p = cellProgress(cell, ctx);
      if (!p.done) out.push({ cell, reason: "기한이 지났어요" });
    }
  }
  return out;
}

/** 그 주의 돌아보기 행 (집중 칸 · 한 줄) */
export function reviewOf(reviews: DreamReviewRow[], kind: PeriodKind, start: string) {
  return reviews.find((r) => r.period === kind && r.period_start === start) ?? null;
}

/* ───────── 기록·감정과 잇기 (Phase 5) ───────── */

export interface EmotionSplit {
  emotion: string;
  /** 한 날 중 그 감정이 나온 날 비율 */
  done: number;
  /** 안 한 날 중 그 감정이 나온 날 비율 */
  missed: number;
}

/** 이 수보다 적은 날이면 비교하지 않는다 */
export const SPLIT_MIN_DAYS = 5;

/**
 * 반복 칸: 체크한 날 vs 해야 했는데 안 한 날의 감정.
 * 기록(감정 태그)이 있는 날만 센다. 위기 표시 기록은 뺀다. 원인이 아니라 "함께 나타났다"만 말한다.
 */
export function habitEmotionSplit(habit: HabitRow, checks: Set<string> | undefined, entries: EntryWithTags[], today: string, from: string) {
  const emotionsByDay = new Map<string, Set<string>>();
  for (const e of entries) {
    if (e.risk_flag || e.entry_date < from || e.entry_date > today) continue;
    const ems = e.entry_tags.filter((t) => t.kind === "emotion").map((t) => t.value);
    if (!ems.length) continue;
    const set = emotionsByDay.get(e.entry_date) ?? new Set<string>();
    ems.forEach((x) => set.add(x));
    emotionsByDay.set(e.entry_date, set);
  }
  const start = from > habit.started_at ? from : habit.started_at;
  const due = habitDaysBetween(habit, start, today).filter((d) => d !== today || checks?.has(d));
  const doneDays = due.filter((d) => checks?.has(d) && emotionsByDay.has(d));
  const missedDays = due.filter((d) => !checks?.has(d) && emotionsByDay.has(d));
  if (doneDays.length < SPLIT_MIN_DAYS || missedDays.length < SPLIT_MIN_DAYS) {
    return { enough: false as const, doneDays: doneDays.length, missedDays: missedDays.length, rows: [] as EmotionSplit[] };
  }
  const rate = (days: string[], em: string) => days.filter((d) => emotionsByDay.get(d)!.has(em)).length / days.length;
  const all = new Set<string>();
  for (const d of [...doneDays, ...missedDays]) emotionsByDay.get(d)!.forEach((x) => all.add(x));
  const rows = [...all]
    .map((emotion) => ({ emotion, done: rate(doneDays, emotion), missed: rate(missedDays, emotion) }))
    .sort((a, b) => Math.abs(b.done - b.missed) - Math.abs(a.done - a.missed));
  return { enough: true as const, doneDays: doneDays.length, missedDays: missedDays.length, rows };
}
