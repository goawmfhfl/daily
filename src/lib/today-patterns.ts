import { format, parseISO, subDays } from "date-fns";
import { EMOTION_META, type Emotion } from "@/lib/constants";
import { TIME_SLOTS, WEEKDAY_KO, seoulHour, slotOf, type TimeSlot } from "@/lib/report-metrics";
import { isCountHabit, scheduleLabel } from "@/lib/habit-goal";
import { formatDateKo, habitDaysBetween, isHabitDay } from "@/lib/utils";
import { doneDates, entriesByDate, habitMood } from "@/lib/habit-stats";
import { eventCountsText, eventStatsLines } from "@/lib/event-stats";
import type { EntryFactorRow, EntryWithTags, FactorEntityRow, HabitCheckRow, HabitRow } from "@/lib/types";

/**
 * "오늘의 나" 입력 (docs/today-message.md).
 * 숫자(요일·시간대별 스트레스·에너지·감정·요인, 활동한 날과 안 한 날)는 코드가 세고,
 * AI 는 그 표와 근거 기록을 읽고 오늘 주의할 행동과 해 볼 행동을 고른다.
 */

/** 이만큼 지난 날까지 읽는다 */
export const TODAY_WINDOW_DAYS = 56;
/** 기간 안 기록이 이보다 적으면 패턴을 말하지 않는다 */
export const TODAY_MIN_ENTRIES = 7;
/** 근거 기록으로 넣는 최대 수 · 본문 길이 */
const MAX_EVIDENCE = 45;
const BODY_CHARS = 280;

export const squash = (s: string) => s.replace(/\s+/g, " ").trim();

const num = (e: EntryWithTags, kind: string) => {
  const v = Number(e.entry_tags.find((t) => t.kind === kind)?.value);
  return Number.isFinite(v) ? v : null;
};
const tagValues = (e: EntryWithTags, kind: string) => e.entry_tags.filter((t) => t.kind === kind).map((t) => t.value);
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
};
const slotOfEntry = (e: EntryWithTags) => slotOf(seoulHour(e.occurred_at ?? e.created_at));
const slotLabel = (s: TimeSlot) => TIME_SLOTS.find((x) => x.key === s)!.label;
const dayKo = (d: string) => `${formatDateKo(d, "M월 d일")} (${WEEKDAY_KO[parseISO(d).getDay()]})`;
const fmt = (v: number | null) => (v == null ? "-" : String(v));

function topCounts(values: string[], n: number) {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

function summary(list: EntryWithTags[]) {
  return {
    n: list.length,
    stress: avg(list.map((e) => num(e, "stress_level"))),
    energy: avg(list.map((e) => num(e, "energy"))),
    emotions: topCounts(list.flatMap((e) => tagValues(e, "emotion")), 4),
  };
}

const emotionsText = (list: [string, number][]) => list.map(([k, v]) => `${k} ${v}`).join(", ") || "-";

/** 감정 요인: 합친 요인은 합친 쪽 이름으로, 숨긴 요인은 뺀다 */
function factorIndex(factors: EntryFactorRow[], entities: FactorEntityRow[]) {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const resolve = (id: string) => {
    let e = byId.get(id);
    for (let i = 0; e?.merged_into && i < 5; i++) e = byId.get(e.merged_into);
    return e && !e.hidden ? e : null;
  };
  const byEntry = new Map<string, { emotion: string; name: string }[]>();
  for (const f of factors) {
    const e = resolve(f.entity_id);
    if (!e) continue;
    const list = byEntry.get(f.entry_id) ?? [];
    list.push({ emotion: f.emotion, name: e.name });
    byEntry.set(f.entry_id, list);
  }
  return byEntry;
}

function factorsText(list: EntryWithTags[], byEntry: Map<string, { emotion: string; name: string }[]>) {
  const perEmotion = new Map<string, string[]>();
  for (const e of list) {
    for (const f of byEntry.get(e.id) ?? []) {
      perEmotion.set(f.emotion, [...(perEmotion.get(f.emotion) ?? []), f.name]);
    }
  }
  return [...perEmotion.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([emotion, names]) => `${emotion} ← ${topCounts(names, 3).map(([k, v]) => `${k} ${v}`).join(", ")}`)
    .join(" / ");
}

export interface TodayInput {
  text: string;
  refs: Record<number, { id: string; date: string }>;
  /** 인용 확인용: 기록 id → 본문 (공백 하나로) */
  bodies: Map<string, string>;
  weekday: number;
  basis: { from: string; to: string; entries: number; same_weekday: number };
}

/** entries: 기간 안, 위기 표시 뺀 기록 (순서 무관) */
export function buildTodayInput(input: {
  today: string;
  entries: EntryWithTags[];
  factors: EntryFactorRow[];
  entities: FactorEntityRow[];
  habits: HabitRow[];
  checks: HabitCheckRow[];
}): TodayInput {
  const { today, habits, checks } = input;
  const entries = [...input.entries].sort(
    (a, b) => a.entry_date.localeCompare(b.entry_date) || (a.occurred_at ?? a.created_at).localeCompare(b.occurred_at ?? b.created_at),
  );
  const weekday = parseISO(today).getDay();
  const from = format(subDays(parseISO(today), TODAY_WINDOW_DAYS), "yyyy-MM-dd");
  const yesterday = format(subDays(parseISO(today), 1), "yyyy-MM-dd");
  const from7 = format(subDays(parseISO(today), 7), "yyyy-MM-dd");
  const byEntry = factorIndex(input.factors, input.entities);

  const same = entries.filter((e) => parseISO(e.entry_date).getDay() === weekday);
  const others = entries.filter((e) => parseISO(e.entry_date).getDay() !== weekday);
  const lines: string[] = [`[오늘] ${dayKo(today)}`, ""];

  // 1) 같은 요일
  const sameDays = new Set(same.map((e) => e.entry_date)).size;
  const wd = WEEKDAY_KO[weekday];
  lines.push(`[같은 요일: 최근 ${TODAY_WINDOW_DAYS / 7}주 ${wd}요일 ${sameDays}일 · 기록 ${same.length}건]`);
  if (same.length) {
    const s = summary(same);
    const o = summary(others);
    lines.push(
      `- 전체: 스트레스 ${fmt(s.stress)} (다른 요일 ${fmt(o.stress)}) · 에너지 ${fmt(s.energy)} (다른 요일 ${fmt(o.energy)})`,
      `- 감정: ${emotionsText(s.emotions)}`,
    );
    const slots = TIME_SLOTS.map(({ key }) => {
      const here = same.filter((e) => slotOfEntry(e) === key);
      if (!here.length) return null;
      const a = summary(here);
      const b = summary(others.filter((e) => slotOfEntry(e) === key));
      return `${slotLabel(key)} ${a.n}건 (스트레스 ${fmt(a.stress)} · 다른 요일 ${slotLabel(key)} ${fmt(b.stress)}, 에너지 ${fmt(a.energy)}, 주로 ${a.emotions[0]?.[0] ?? "-"})`;
    }).filter(Boolean);
    lines.push(`- 시간대: ${slots.join(" | ")}`);
    const ev = eventCountsText(same);
    if (ev) lines.push(`- 사건 유형: ${ev}`);
    const stressors = topCounts(same.flatMap((e) => tagValues(e, "stressor")), 5);
    if (stressors.length) lines.push(`- 스트레스 원인 태그: ${stressors.map(([k, v]) => `${k}${v > 1 ? ` ${v}` : ""}`).join(", ")}`);
    const f = factorsText(same, byEntry);
    if (f) lines.push(`- 감정 요인: ${f}`);
  } else {
    lines.push("- 이 요일 기록이 없음");
  }
  lines.push("");

  // 2) 요일별 · 시간대별 (비교용)
  lines.push(
    "[요일별 스트레스·에너지 (건수)]",
    [1, 2, 3, 4, 5, 6, 0]
      .map((d) => {
        const a = summary(entries.filter((e) => parseISO(e.entry_date).getDay() === d));
        return `${WEEKDAY_KO[d]} ${fmt(a.stress)}·${fmt(a.energy)} (${a.n})`;
      })
      .join(" | "),
    "[시간대별 스트레스·에너지 (건수, 모든 요일)]",
    TIME_SLOTS.map(({ key }) => {
      const a = summary(entries.filter((e) => slotOfEntry(e) === key));
      return `${slotLabel(key)} ${fmt(a.stress)}·${fmt(a.energy)} (${a.n})`;
    }).join(" | "),
  );
  const evLines = eventStatsLines(entries, 3);
  if (evLines.length) lines.push(`[사건 유형별 (최근 ${TODAY_WINDOW_DAYS / 7}주, 3건 이상)]`, evLines.join(" | "));
  lines.push("");

  // 3) 최근 7일 흐름
  const recent = entries.filter((e) => e.entry_date >= from7);
  const before = entries.filter((e) => e.entry_date < from7 && e.entry_date >= format(subDays(parseISO(today), 28), "yyyy-MM-dd"));
  const r = summary(recent);
  const b = summary(before);
  lines.push(
    `[최근 7일 흐름: 기록 ${r.n}건] 스트레스 ${fmt(r.stress)} (그 전 3주 ${fmt(b.stress)}) · 에너지 ${fmt(r.energy)} (그 전 3주 ${fmt(b.energy)}) · 감정 ${emotionsText(r.emotions)}`,
  );
  for (const d of [...new Set(recent.map((e) => e.entry_date))]) {
    const a = summary(recent.filter((e) => e.entry_date === d));
    lines.push(`- ${dayKo(d)} ${a.n}건 · 스트레스 ${fmt(a.stress)} · 에너지 ${fmt(a.energy)} · ${a.emotions.map(([k]) => k).join(", ") || "-"}`);
  }
  const rev = eventCountsText(recent);
  if (rev) lines.push(`- 최근 7일 사건 유형: ${rev}`);
  const rf = factorsText(recent, byEntry);
  if (rf) lines.push(`- 최근 7일 감정 요인: ${rf}`);
  lines.push("");

  // 4) 지속 활동: 오늘 할 것, 한 날과 안 한 날의 에너지·스트레스
  const active = habits.filter((h) => h.active);
  if (active.length) {
    lines.push("[지속 활동]");
    // 지속 활동 탭과 같은 셈 (src/lib/habit-stats.ts): 기록이 있는 날만 비교한다
    const byDate = entriesByDate(entries);
    const today14 = format(subDays(parseISO(today), 14), "yyyy-MM-dd");
    for (const h of active) {
      const done = doneDates(checks, h.id);
      let head: string;
      if (isCountHabit(h)) {
        head = `${h.name} (${scheduleLabel(h)})`;
      } else {
        const start = h.started_at > from ? h.started_at : from;
        const recentDue = habitDaysBetween(h, start, yesterday).filter((d) => d >= today14);
        const recentDone = recentDue.filter((d) => done.has(d)).length;
        head = `${h.name} (${scheduleLabel(h)}${isHabitDay(h, today) ? ", 오늘 할 날" : ", 오늘은 쉬는 날"}) 최근 2주 ${recentDone}/${recentDue.length}일`;
      }
      const m = habitMood(h, done, byDate, from, yesterday);
      const cmp = m.enough
        ? ` · 한 날 ${m.did.days}일 스트레스 ${fmt(m.did.stress)} 에너지 ${fmt(m.did.energy)} / 안 한 날 ${m.skipped.days}일 스트레스 ${fmt(m.skipped.stress)} 에너지 ${fmt(m.skipped.energy)}`
        : "";
      lines.push(`- ${head}${cmp}`);
    }
    lines.push("");
  }

  // 5) 근거 기록: 같은 요일 · 어제 · 최근 7일 중 힘들었던 기록
  const lastDay = entries.length ? entries[entries.length - 1].entry_date : null;
  const negative = (e: EntryWithTags) =>
    (num(e, "stress_level") ?? 0) >= 4 ||
    (num(e, "energy") ?? 5) <= 2 ||
    tagValues(e, "emotion").some((em) => EMOTION_META[em as Emotion]?.polarity === "negative");
  const picked = new Map<string, EntryWithTags>();
  for (const e of [...same].reverse().slice(0, 30)) picked.set(e.id, e);
  for (const e of entries.filter((e) => e.entry_date === lastDay)) picked.set(e.id, e);
  for (const e of [...recent].reverse().filter(negative)) {
    if (picked.size >= MAX_EVIDENCE) break;
    picked.set(e.id, e);
  }
  const evidence = entries.filter((e) => picked.has(e.id));
  const refs: TodayInput["refs"] = {};
  const bodies = new Map<string, string>();
  lines.push("[근거 기록] (본문은 앞부분만)");
  evidence.forEach((e, i) => {
    const n = i + 1;
    refs[n] = { id: e.id, date: e.entry_date };
    const body = squash(e.content);
    bodies.set(e.id, body);
    const at = e.occurred_at ?? e.created_at;
    const hhmm = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(at));
    const meta = [
      tagValues(e, "emotion").join(",") || "-",
      tagValues(e, "event").join(",") || "-",
      `스트레스 ${fmt(num(e, "stress_level"))} · 에너지 ${fmt(num(e, "energy"))}`,
      tagValues(e, "stressor")[0] ? `원인: ${tagValues(e, "stressor")[0]}` : "",
    ]
      .filter(Boolean)
      .join(" | ");
    lines.push(`[#${n}] ${dayKo(e.entry_date)} ${slotLabel(slotOfEntry(e))} ${hhmm} | ${meta}`, body.slice(0, BODY_CHARS), "");
  });

  return {
    text: lines.join("\n").trim(),
    refs,
    bodies,
    weekday,
    basis: { from, to: yesterday, entries: entries.length, same_weekday: same.length },
  };
}
