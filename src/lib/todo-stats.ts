import { addDaysKey, formatDateKo, weekdayOf } from "@/lib/utils";
import { isPostpone, postponeCount, type TodoRow } from "@/lib/todo";

/*
 * 할 일 셈 (지속 활동의 "할 일" · 오늘 할 일 카드 · 리포트 · AI 돌아보기가 같은 숫자를 쓰게 한곳에 둔다).
 *
 * 세는 단위는 "그날 하기로 한 일" 한 번이다. 화요일에 하려다 수요일로 미뤄 끝냈으면
 * 화요일은 못 끝냄 1, 수요일은 끝냄 1. 안 하기로 한 일과 아직 하지 않은 오늘 일은 세지 않는다.
 */

/** 돌아보는 기간 */
export const TODO_WEEKS = 8;
export const TODO_WINDOW_DAYS = TODO_WEEKS * 7;
/** 이만큼은 있어야 비율을 견준다 */
export const MIN_SLOTS = 4;
export const MIN_DAYS = 3;
/** 이보다 작은 비율 차이는 말하지 않는다 */
export const MIN_GAP = 0.15;

interface Slot {
  day: string;
  done: boolean;
}

export function todoSlots(t: TodoRow, today: string): Slot[] {
  const out: Slot[] = t.moves.filter(isPostpone).map((m) => ({ day: m.from, done: false }));
  if (t.status === "done" && t.done_date) {
    // 하려던 날보다 먼저 끝냈으면 끝낸 날에, 늦게 끝냈으면 하려던 날은 못 끝낸 것
    out.push(t.done_date <= t.due_date ? { day: t.done_date, done: true } : { day: t.due_date, done: false });
  } else if (t.status === "open" && t.due_date < today) {
    out.push({ day: t.due_date, done: false });
  }
  return out;
}

export interface Rate {
  done: number;
  total: number;
}
export const ratio = (r: Rate) => (r.total ? r.done / r.total : 0);
export const percent = (r: Rate) => Math.round(ratio(r) * 100);

export const LOADS = [
  { key: "light", label: "1~3개", min: 1, max: 3 },
  { key: "mid", label: "4~6개", min: 4, max: 6 },
  { key: "heavy", label: "7개 이상", min: 7, max: 9999 },
] as const;

export interface TodoStats {
  /** 그날 하기로 한 일 중 그날 끝낸 것 */
  kept: Rate;
  /** 끝낸 할 일 수 (늦게 끝낸 것 포함) */
  completed: number;
  /** 그중 처음 정한 날까지 끝낸 것 */
  onFirstDay: number;
  postponed: number;
  dropped: number;
  /** 할 일이 있던 날 하루 평균 개수 */
  perDay: number | null;
  days: { date: string; done: number; missed: number }[];
  loads: (Rate & { label: string; max: number; days: number })[];
  /** 0=일 … 6=토 */
  weekdays: (Rate & { day: number; days: number })[];
  categories: (Rate & { name: string; postponed: number })[];
  reasons: { name: string; count: number }[];
}

export function todoStats(todos: TodoRow[], from: string, today: string): TodoStats {
  const inRange = (d: string) => d >= from && d <= today;
  const byDay = new Map<string, Rate>();
  const byCategory = new Map<string, Rate & { postponed: number }>();
  const reasons = new Map<string, number>();
  const kept: Rate = { done: 0, total: 0 };
  let postponed = 0;

  for (const t of todos) {
    const cat = t.category ?? "기타";
    const c = byCategory.get(cat) ?? { done: 0, total: 0, postponed: 0 };
    for (const s of todoSlots(t, today)) {
      if (!inRange(s.day)) continue;
      const d = byDay.get(s.day) ?? { done: 0, total: 0 };
      for (const r of [d, c, kept]) {
        r.total++;
        if (s.done) r.done++;
      }
      byDay.set(s.day, d);
    }
    for (const m of t.moves) {
      if (!isPostpone(m) || !inRange(m.on)) continue;
      postponed++;
      c.postponed++;
      if (m.reason) reasons.set(m.reason, (reasons.get(m.reason) ?? 0) + 1);
    }
    if (c.total || c.postponed) byCategory.set(cat, c);
  }

  const days: TodoStats["days"] = [];
  for (let d = from; d <= today; d = addDaysKey(d, 1)) {
    const r = byDay.get(d);
    days.push({ date: d, done: r?.done ?? 0, missed: r ? r.total - r.done : 0 });
  }
  // 개수 · 요일 비교는 끝난 날만 (오늘은 아직 남은 일이 있다)
  const past = [...byDay].filter(([d]) => d < today);
  const sum = (list: [string, Rate][]) => ({
    done: list.reduce((n, [, r]) => n + r.done, 0),
    total: list.reduce((n, [, r]) => n + r.total, 0),
    days: list.length,
  });
  const completed = todos.filter((t) => t.status === "done" && t.done_date && inRange(t.done_date));

  return {
    kept,
    completed: completed.length,
    onFirstDay: completed.filter((t) => t.done_date! <= t.origin_date).length,
    postponed,
    dropped: todos.filter((t) => t.status === "dropped" && inRange(t.due_date)).length,
    perDay: past.length ? Math.round((sum(past).total / past.length) * 10) / 10 : null,
    days,
    loads: LOADS.map((l) => ({ label: l.label, max: l.max, ...sum(past.filter(([, r]) => r.total >= l.min && r.total <= l.max)) })),
    weekdays: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, ...sum(past.filter(([d]) => weekdayOf(d) === day)) })),
    categories: [...byCategory].map(([name, c]) => ({ name, ...c })).sort((a, b) => b.total - a.total),
    reasons: [...reasons].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  };
}

/** 두 번 이상 미루고 아직 안 끝낸 일 */
export function stuckTodos(todos: TodoRow[]) {
  return todos
    .filter((t) => t.status === "open" && postponeCount(t) >= 2)
    .sort((a, b) => postponeCount(b) - postponeCount(a));
}

/** 하루 개수별 비교가 되면: 가장 잘 끝내는 개수와 못 끝내는 개수 */
export function loadGap(s: TodoStats) {
  const ok = s.loads.filter((l) => l.days >= MIN_DAYS).sort((a, b) => ratio(b) - ratio(a));
  if (ok.length < 2) return null;
  const best = ok[0];
  const worst = ok[ok.length - 1];
  return ratio(best) - ratio(worst) >= MIN_GAP ? { best, worst } : null;
}

export const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];

/** 숫자에서 바로 읽히는 것 (AI 없이). 표본이 적거나 차이가 작으면 말하지 않는다 */
export function todoFindings(s: TodoStats): string[] {
  const out: string[] = [];
  const load = loadGap(s);
  if (load) {
    out.push(
      `할 일이 하루 ${load.best.label}인 날은 ${percent(load.best)}%를 그날 끝냈고, ${load.worst.label}인 날은 ${percent(load.worst)}%였어요.`,
    );
  }
  const days = s.weekdays.filter((d) => d.days >= MIN_DAYS && d.total >= MIN_SLOTS).sort((a, b) => ratio(b) - ratio(a));
  if (days.length >= 2) {
    const [a, z] = [days[0], days[days.length - 1]];
    if (ratio(a) - ratio(z) >= MIN_GAP) {
      out.push(`${WEEKDAY[a.day]}요일에 가장 잘 끝내고(${percent(a)}%), ${WEEKDAY[z.day]}요일에 가장 많이 남아요(${percent(z)}%).`);
    }
  }
  const cats = s.categories.filter((c) => c.total >= MIN_SLOTS && c.name !== "기타").sort((a, b) => ratio(b) - ratio(a));
  if (cats.length >= 2) {
    const [a, z] = [cats[0], cats[cats.length - 1]];
    if (ratio(a) - ratio(z) >= MIN_GAP) {
      out.push(`‘${a.name}’ 할 일은 ${percent(a)}%를 그날 끝냈고, ‘${z.name}’ 할 일은 ${percent(z)}%였어요.`);
    }
  }
  const picked = s.reasons.reduce((n, r) => n + r.count, 0);
  const top = s.reasons[0];
  if (top && picked >= MIN_SLOTS && top.count > (s.reasons[1]?.count ?? 0)) {
    out.push(`미룬 이유로 ‘${top.name}’을 가장 많이 골랐어요 (${picked}번 중 ${top.count}번).`);
  }
  return out;
}

/* ───────── AI 입력용 글 ───────── */

const md = (d: string) => formatDateKo(d, "M/d(EEE)");

/** 할 일 하나를 한 줄로 */
export function todoLine(t: TodoRow, today: string) {
  const n = postponeCount(t);
  const reasons = [...new Set(t.moves.flatMap((m) => (m.reason ? [m.reason] : [])))];
  const end =
    t.status === "done"
      ? `${md(t.done_date!)} 끝냄`
      : t.status === "dropped"
        ? "안 하기로 함"
        : t.due_date < today
          ? "못 끝내고 남음"
          : `${md(t.due_date)}에 할 예정`;
  return [
    t.title.replace(/\s+/g, " "),
    t.category ?? "분야 없음",
    ...(t.important ? ["꼭 할 일"] : []),
    `처음 ${md(t.origin_date)}`,
    ...(n ? [`${n}번 미룸${reasons.length ? `(${reasons.join(", ")})` : ""}`] : []),
    end,
  ].join(" · ");
}

/** 셈 요약 (모델은 이 숫자만 쓴다) */
export function todoStatsText(s: TodoStats) {
  const r = (x: Rate) => `${x.done}/${x.total} (${percent(x)}%)`;
  const lines = [
    `- 그날 하기로 한 일 중 그날 끝냄: ${r(s.kept)}`,
    `- 끝낸 할 일 ${s.completed}개 (처음 정한 날까지 ${s.onFirstDay}개), 미룬 횟수 ${s.postponed}번, 안 하기로 한 일 ${s.dropped}개, 하루 평균 ${s.perDay ?? "-"}개`,
  ];
  const loads = s.loads.filter((l) => l.days);
  if (loads.length) lines.push(`- 하루 개수별: ${loads.map((l) => `${l.label} ${r(l)}, ${l.days}일`).join(" / ")}`);
  const days = WEEKDAY_ORDER.map((d) => s.weekdays[d]).filter((d) => d.total);
  if (days.length) lines.push(`- 요일별: ${days.map((d) => `${WEEKDAY[d.day]} ${r(d)}`).join(" / ")}`);
  if (s.categories.length) lines.push(`- 분야별: ${s.categories.map((c) => `${c.name} ${r(c)}, ${c.postponed}번 미룸`).join(" / ")}`);
  if (s.reasons.length) lines.push(`- 고른 미룬 이유: ${s.reasons.map((x) => `${x.name} ${x.count}번`).join(", ")}`);
  const active = s.days.filter((d) => d.done + d.missed).slice(-60);
  if (active.length) lines.push(`- 날짜별(끝냄/하기로 한 일): ${active.map((d) => `${md(d.date)} ${d.done}/${d.done + d.missed}`).join(", ")}`);
  return lines.join("\n");
}

/** 기간과 겹치는 할 일 (그 전에 끝났거나 아직 오지 않은 것은 뺀다) */
export function todosInPeriod(todos: TodoRow[], from: string, to: string) {
  return todos.filter(
    (t) => t.origin_date <= to && ((t.done_date ?? t.due_date) >= from || (t.status === "open" && t.due_date < from)),
  );
}

const REPORT_TODO_LIMIT = 150;

/** 리포트 입력. 그 기간에 할 일을 쓰지 않았으면 null */
export function todoReportInput(todos: TodoRow[], from: string, to: string): { text: string; stats: TodoStats } | null {
  const list = todosInPeriod(todos, from, to).sort((a, b) => a.origin_date.localeCompare(b.origin_date));
  const stats = todoStats(list, from, to);
  if (!stats.kept.total && !stats.completed) return null;
  const shown = list.slice(-REPORT_TODO_LIMIT);
  return {
    stats,
    text: [
      todoStatsText(stats),
      `[할 일 목록${shown.length < list.length ? ` (최근 ${shown.length}개)` : ""}]`,
      ...shown.map((t) => `- ${todoLine(t, to)}`),
    ].join("\n"),
  };
}

/* ───────── AI 돌아보기 ───────── */

/** 결과가 나온 할 일이 이만큼은 있어야 돌아보기를 쓴다 */
export const TODO_INSIGHT_MIN = 8;
/** 돌아보기에 읽는 최근 할 일 수 */
export const TODO_INSIGHT_LIMIT = 150;

/** 돌아보기를 쓴 뒤로 할 일이 바뀌었는지 보는 지문 */
export function todoSig(todos: TodoRow[]) {
  const last = todos.reduce((m, t) => (t.updated_at > m ? t.updated_at : m), "");
  return `${todos.length}|${last}`;
}
