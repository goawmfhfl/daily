import { habitDaysBetween } from "@/lib/utils";
import { habitTally, isCountHabit, periodProgress, scheduleLabel } from "@/lib/habit-goal";
import type { EntryWithTags, HabitCheckRow, HabitRow } from "@/lib/types";

/**
 * 지속 활동 셈 (지속 활동 탭 · 오늘의 나가 같은 숫자를 쓰게 한곳에 둔다)
 *  - 체크율: 해야 했던 만큼 중 한 만큼 (habitTally)
 *  - 한 날 vs 안 한 날: 기록이 있는 날만, 그날 기록의 스트레스·에너지·감정
 */

/** 한 날 · 안 한 날이 각각 이만큼은 있어야 비교한다 */
export const MOOD_MIN_DAYS = 3;
/** 이보다 작은 평균 차이는 "차이 없음"으로 본다 */
export const MOOD_MIN_DIFF = 0.3;

export function doneDates(checks: HabitCheckRow[], habitId: string) {
  return new Set(checks.filter((c) => c.habit_id === habitId && c.done).map((c) => c.entry_date));
}

export function missedDates(checks: HabitCheckRow[], habitId: string) {
  return new Set(checks.filter((c) => c.habit_id === habitId && c.missed).map((c) => c.entry_date));
}

export interface HabitRate {
  value: number;
  /** "12/20일", "5/6회" */
  figure: string;
  hint: string;
}

/** from~today 체크율. 요일 활동은 오늘 아직 체크 전이면 오늘은 빼고, 횟수 활동은 기간마다 목표 횟수 */
export function habitRate(h: HabitRow, checks: HabitCheckRow[], from: string, today: string): HabitRate {
  const dates = doneDates(checks, h.id);
  const { due, hit } = habitTally(h, dates, from, today, today);
  if (isCountHabit(h)) {
    const cur = periodProgress(h, dates, today, today);
    // 아직 끝난 기간이 없으면 이번 기간 횟수로
    return due
      ? { value: hit / due, figure: `${hit}/${due}회`, hint: `${scheduleLabel(h)} · ${cur.label}` }
      : { value: Math.min(1, cur.count / cur.target), figure: `${cur.count}/${cur.target}회`, hint: `${scheduleLabel(h)} · ${cur.name}` };
  }
  return {
    value: due ? hit / due : 0,
    figure: `${hit}/${due}일`,
    hint: `${scheduleLabel(h)} · ${due ? Math.round((hit / due) * 100) : 0}%`,
  };
}

const num = (e: EntryWithTags, kind: string) => {
  const v = Number(e.entry_tags.find((t) => t.kind === kind)?.value);
  return Number.isFinite(v) && v > 0 ? v : null;
};

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

export interface MoodSide {
  days: number;
  stress: number | null;
  energy: number | null;
  /** 많이 느낀 감정 (최대 3) */
  emotions: [string, number][];
}

export interface HabitMood {
  did: MoodSide;
  skipped: MoodSide;
  /** 양쪽 다 MOOD_MIN_DAYS 이상 */
  enough: boolean;
}

/** 그 날들의 기록에서 본 기분 (할 일 인사이트도 쓴다) */
export function moodSide(days: string[], byDate: Map<string, EntryWithTags[]>): MoodSide {
  const list = days.flatMap((d) => byDate.get(d) ?? []);
  const count = new Map<string, number>();
  for (const e of list) for (const t of e.entry_tags) if (t.kind === "emotion") count.set(t.value, (count.get(t.value) ?? 0) + 1);
  return {
    days: days.length,
    stress: avg(list.map((e) => num(e, "stress_level"))),
    energy: avg(list.map((e) => num(e, "energy"))),
    emotions: [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3),
  };
}

/** 기록을 날짜별로 */
export function entriesByDate(entries: EntryWithTags[]) {
  const m = new Map<string, EntryWithTags[]>();
  for (const e of entries) {
    const list = m.get(e.entry_date);
    if (list) list.push(e);
    else m.set(e.entry_date, [e]);
  }
  return m;
}

/**
 * from~to 동안 그 활동을 한 날과 안 한 날의 기록 비교 (기록이 있는 날만).
 * 요일 활동은 해야 했던 날만, 횟수 활동은 정한 날이 없으니 기록이 있는 모든 날.
 */
export function habitMood(
  h: HabitRow,
  done: Set<string>,
  byDate: Map<string, EntryWithTags[]>,
  from: string,
  to: string,
): HabitMood {
  const start = h.started_at > from ? h.started_at : from;
  const due = isCountHabit(h)
    ? [...byDate.keys()].filter((d) => d >= start && d <= to)
    : habitDaysBetween(h, start, to).filter((d) => byDate.has(d));
  const did = due.filter((d) => done.has(d));
  const skipped = due.filter((d) => !done.has(d));
  return {
    did: moodSide(did, byDate),
    skipped: moodSide(skipped, byDate),
    enough: did.length >= MOOD_MIN_DAYS && skipped.length >= MOOD_MIN_DAYS,
  };
}

/** 한 날 - 안 한 날 (둘 중 하나라도 없으면 null) */
export function moodDiff(m: HabitMood, key: "stress" | "energy") {
  const a = m.did[key];
  const z = m.skipped[key];
  return a == null || z == null ? null : Math.round((a - z) * 10) / 10;
}
