import { EVENT_TYPES } from "@/lib/constants";
import type { EntryWithTags } from "@/lib/types";

/**
 * 사건 유형별 셈: 그 유형이 붙은 기록 수와 스트레스 · 에너지 평균.
 * 리포트 · 오늘의 나가 "어떤 일에서 지치고 어떤 일에서 힘이 나는지"를 숫자로 보게 한다.
 */

export interface EventStat {
  type: string;
  n: number;
  stress: number | null;
  energy: number | null;
}

const num = (e: EntryWithTags, kind: string) => {
  const v = Number(e.entry_tags.find((t) => t.kind === kind)?.value);
  return Number.isFinite(v) && v > 0 ? v : null;
};

const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};

export function eventTypesOf(e: EntryWithTags) {
  return [...new Set(e.entry_tags.filter((t) => t.kind === "event").map((t) => t.value))];
}

/** 많이 나온 유형부터 (같으면 EVENT_TYPES 순서) */
export function eventStats(entries: EntryWithTags[]): EventStat[] {
  const by = new Map<string, EntryWithTags[]>();
  for (const e of entries) for (const t of eventTypesOf(e)) by.set(t, [...(by.get(t) ?? []), e]);
  const order = (t: string) => {
    const i = (EVENT_TYPES as readonly string[]).indexOf(t);
    return i < 0 ? EVENT_TYPES.length : i;
  };
  return [...by.entries()]
    .map(([type, list]) => ({
      type,
      n: list.length,
      stress: avg(list.map((e) => num(e, "stress_level"))),
      energy: avg(list.map((e) => num(e, "energy"))),
    }))
    .sort((a, b) => b.n - a.n || order(a.type) - order(b.type));
}

/** "일 12건 (스트레스 2.8 · 에너지 3)" 줄들. min 건 미만은 뺀다 */
export function eventStatsLines(entries: EntryWithTags[], min = 2) {
  const f = (v: number | null) => (v == null ? "-" : String(v));
  return eventStats(entries)
    .filter((s) => s.n >= min)
    .map((s) => `${s.type} ${s.n}건 (스트레스 ${f(s.stress)} · 에너지 ${f(s.energy)})`);
}

/** "일 5, 공부 4" (많은 순 n개) */
export function eventCountsText(entries: EntryWithTags[], n = 5) {
  return eventStats(entries)
    .slice(0, n)
    .map((s) => `${s.type} ${s.n}`)
    .join(", ");
}
