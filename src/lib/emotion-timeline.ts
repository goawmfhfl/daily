import { addMonths, endOfMonth, format, parseISO } from "date-fns";
import { EMOTION_CHART_ORDER } from "@/lib/constants";
import { addDaysKey, weekStartKey } from "@/lib/utils";
import type { EntryFactorRow, EntryWithTags, FactorEntityRow, PeriodKind } from "@/lib/types";

/**
 * 타임라인 감정 인사이트 집계 (AI 없이, 캐시에서 바로).
 * 세는 단위는 "기록 수": 한 기록에서 같은 요인이 여러 번 나와도 그 감정에서 1번.
 * docs/emotion-timeline.md 의 4-4 규칙을 따른다.
 */

/* ───────── 기간 ───────── */

export function periodStartOf(date: string, kind: PeriodKind) {
  return kind === "week" ? weekStartKey(date) : `${date.slice(0, 7)}-01`;
}

export function periodEndOf(start: string, kind: PeriodKind) {
  return kind === "week" ? addDaysKey(start, 6) : format(endOfMonth(parseISO(start)), "yyyy-MM-dd");
}

export function shiftPeriod(start: string, kind: PeriodKind, n: number) {
  return kind === "week" ? addDaysKey(start, n * 7) : format(addMonths(parseISO(start), n), "yyyy-MM-dd");
}

/** 11.24 – 11.30 / 2026년 11월 */
export function periodLabel(start: string, kind: PeriodKind, short = false) {
  const d = parseISO(start);
  if (kind === "month") return short ? `${d.getMonth() + 1}월` : `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  if (short) return format(d, "M/d");
  return `${format(d, "M.d")} – ${format(parseISO(addDaysKey(start, 6)), "M.d")}`;
}

/** 지금 기간과 비교해 "이번 주 / 지난주 / 이번 달 / 지난달" */
export function relativePeriodName(start: string, kind: PeriodKind, today: string) {
  const now = periodStartOf(today, kind);
  if (start === now) return kind === "week" ? "이번 주" : "이번 달";
  if (start === shiftPeriod(now, kind, -1)) return kind === "week" ? "지난주" : "지난달";
  return null;
}

/* ───────── 준비: 요인을 기록·사전과 잇기 ───────── */

export interface FactorIndex {
  /** 합쳐진 요인은 합친 곳으로 */
  entity: (id: string) => FactorEntityRow | undefined;
  /** 기록 id → 그 기록의 요인 (합친 곳 기준, 숨긴 요인 제외) */
  byEntry: Map<string, EntryFactorRow[]>;
}

export function buildFactorIndex(factors: EntryFactorRow[], entities: FactorEntityRow[]): FactorIndex {
  const byId = new Map(entities.map((e) => [e.id, e]));
  const resolve = (id: string) => {
    let e = byId.get(id);
    for (let i = 0; e?.merged_into && i < 5; i++) e = byId.get(e.merged_into) ?? e;
    return e;
  };
  const byEntry = new Map<string, EntryFactorRow[]>();
  const seen = new Set<string>();
  for (const f of factors) {
    const ent = resolve(f.entity_id);
    if (!ent || ent.hidden) continue;
    const key = `${f.entry_id}:${ent.id}:${f.emotion}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const list = byEntry.get(f.entry_id) ?? [];
    list.push({ ...f, entity_id: ent.id });
    byEntry.set(f.entry_id, list);
  }
  return { entity: resolve, byEntry };
}

const emotionsOf = (e: EntryWithTags) => e.entry_tags.filter((t) => t.kind === "emotion").map((t) => t.value);

/* ───────── 한 기간 ───────── */

export interface FactorMention {
  entryId: string;
  date: string;
  label: string;
  quote: string;
}

export type Trend = "new" | "up" | "down" | null;

export interface FactorStat {
  entity: FactorEntityRow;
  count: number;
  prevCount: number;
  trend: Trend;
  /** 최신 순 */
  mentions: FactorMention[];
}

export interface EmotionStat {
  emotion: string;
  /** 이 감정이 태그된 기록 수 */
  count: number;
  prevCount: number;
  /** 2번 이상 = 패턴, 1번 = 한 번 있었던 일 (많은 순) */
  factors: FactorStat[];
}

export interface PeriodStats {
  kind: PeriodKind;
  start: string;
  end: string;
  /** 위기 표시를 뺀 기록, 최신 순 */
  entries: EntryWithTags[];
  prevEntryCount: number;
  /** 비교할 만큼 지난 기간 기록이 있는지 (3개 이상) */
  comparable: boolean;
  /** 많은 순, 0인 감정 제외 */
  emotions: EmotionStat[];
}

/** 새로·늘어남 판단에 볼 지난 구간 길이 (주: 4주, 월: 3달) */
const LOOKBACK = { week: 4, month: 3 } as const;
export const MIN_COMPARABLE = 3;

function inRange(e: EntryWithTags, from: string, to: string) {
  return !e.risk_flag && e.entry_date >= from && e.entry_date <= to;
}

/** 기록들에서 감정 × 요인 기록 수 */
function countFactors(entries: EntryWithTags[], index: FactorIndex) {
  const m = new Map<string, Map<string, FactorMention[]>>();
  for (const e of entries) {
    for (const f of index.byEntry.get(e.id) ?? []) {
      const byEntity = m.get(f.emotion) ?? new Map<string, FactorMention[]>();
      const list = byEntity.get(f.entity_id) ?? [];
      list.push({ entryId: e.id, date: e.entry_date, label: f.label, quote: f.quote });
      byEntity.set(f.entity_id, list);
      m.set(f.emotion, byEntity);
    }
  }
  return m;
}

function countEmotions(entries: EntryWithTags[]) {
  const m = new Map<string, number>();
  for (const e of entries) for (const v of new Set(emotionsOf(e))) m.set(v, (m.get(v) ?? 0) + 1);
  return m;
}

export function trendOf(count: number, prevCount: number, seenBefore: boolean, comparable: boolean): Trend {
  if (!comparable || count === 0) return null;
  if (!seenBefore) return "new";
  const diff = count - prevCount;
  if (Math.abs(diff) >= 2 && (prevCount === 0 || Math.max(count, prevCount) / Math.max(1, Math.min(count, prevCount)) >= 1.5))
    return diff > 0 ? "up" : "down";
  return null;
}

export function aggregatePeriod(
  allEntries: EntryWithTags[],
  index: FactorIndex,
  kind: PeriodKind,
  start: string,
): PeriodStats {
  const end = periodEndOf(start, kind);
  const prevStart = shiftPeriod(start, kind, -1);
  const prevEnd = periodEndOf(prevStart, kind);
  const lookStart = shiftPeriod(start, kind, -LOOKBACK[kind]);

  const entries = allEntries
    .filter((e) => inRange(e, start, end))
    .sort((a, b) => (a.entry_date === b.entry_date ? b.created_at.localeCompare(a.created_at) : b.entry_date.localeCompare(a.entry_date)));
  const prev = allEntries.filter((e) => inRange(e, prevStart, prevEnd));
  const look = allEntries.filter((e) => inRange(e, lookStart, prevEnd));
  const comparable = prev.length >= MIN_COMPARABLE;

  const cur = countFactors(entries, index);
  const before = countFactors(prev, index);
  const lookback = countFactors(look, index);
  const emo = countEmotions(entries);
  const emoPrev = countEmotions(prev);

  const emotions: EmotionStat[] = [...emo.entries()]
    .map(([emotion, count]) => {
      const factors: FactorStat[] = [...(cur.get(emotion) ?? new Map<string, FactorMention[]>()).entries()].flatMap(
        ([entityId, mentions]) => {
          const entity = index.entity(entityId);
          if (!entity) return [];
          const prevCount = before.get(emotion)?.get(entityId)?.length ?? 0;
          const seenBefore = lookback.get(emotion)?.has(entityId) ?? false;
          return [{
            entity,
            count: mentions.length,
            prevCount,
            trend: trendOf(mentions.length, prevCount, seenBefore, look.length >= MIN_COMPARABLE),
            mentions: [...mentions].sort((a, b) => b.date.localeCompare(a.date)),
          }];
        },
      );
      factors.sort((a, b) => b.count - a.count || (b.mentions[0]?.date ?? "").localeCompare(a.mentions[0]?.date ?? ""));
      return { emotion, count, prevCount: emoPrev.get(emotion) ?? 0, factors };
    })
    .sort((a, b) => b.count - a.count || EMOTION_CHART_ORDER.indexOf(a.emotion as never) - EMOTION_CHART_ORDER.indexOf(b.emotion as never));

  return { kind, start, end, entries, prevEntryCount: prev.length, comparable, emotions };
}

/** 지난 기간보다 2번 이상 달라진 감정 (큰 순, 최대 3개) */
export function emotionDeltas(stats: PeriodStats, prevEmotions: Map<string, number>) {
  if (!stats.comparable) return [];
  const names = new Set([...stats.emotions.map((e) => e.emotion), ...prevEmotions.keys()]);
  return [...names]
    .map((emotion) => ({
      emotion,
      delta: (stats.emotions.find((e) => e.emotion === emotion)?.count ?? 0) - (prevEmotions.get(emotion) ?? 0),
    }))
    .filter((d) => Math.abs(d.delta) >= 2)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 3);
}

export function prevEmotionCounts(allEntries: EntryWithTags[], kind: PeriodKind, start: string) {
  const prevStart = shiftPeriod(start, kind, -1);
  return countEmotions(allEntries.filter((e) => inRange(e, prevStart, periodEndOf(prevStart, kind))));
}

/* ───────── 기간 띠 (최근 N 기간의 감정 비율) ───────── */

export interface StripCell {
  start: string;
  count: number;
  /** 감정 태그 수 (차트 순서) */
  emotions: { emotion: string; count: number }[];
}

export function periodStrip(allEntries: EntryWithTags[], kind: PeriodKind, last: string, n: number): StripCell[] {
  const cells: StripCell[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const start = shiftPeriod(last, kind, -i);
    const list = allEntries.filter((e) => inRange(e, start, periodEndOf(start, kind)));
    const emo = countEmotions(list);
    cells.push({
      start,
      count: list.length,
      emotions: EMOTION_CHART_ORDER.filter((m) => emo.has(m)).map((m) => ({ emotion: m, count: emo.get(m)! })),
    });
  }
  return cells;
}

/* ───────── 요인 흐름 (감정 하나, 최근 N 기간 × 상위 요인) ───────── */

export interface FlowRow {
  entity: FactorEntityRow;
  total: number;
  /** cols 와 같은 순서 */
  counts: number[];
}

export function factorFlow(
  allEntries: EntryWithTags[],
  index: FactorIndex,
  emotion: string,
  kind: PeriodKind,
  last: string,
  n: number,
  top = 5,
): { cols: string[]; rows: FlowRow[] } {
  const cols = Array.from({ length: n }, (_, i) => shiftPeriod(last, kind, i - n + 1));
  const rowMap = new Map<string, number[]>();
  cols.forEach((start, ci) => {
    const list = allEntries.filter((e) => inRange(e, start, periodEndOf(start, kind)));
    const byEntity = countFactors(list, index).get(emotion);
    for (const [id, mentions] of byEntity ?? []) {
      const row = rowMap.get(id) ?? Array(n).fill(0);
      row[ci] = mentions.length;
      rowMap.set(id, row);
    }
  });
  const rows = [...rowMap.entries()]
    .flatMap(([id, counts]) => {
      const entity = index.entity(id);
      return entity ? [{ entity, counts, total: counts.reduce((a, b) => a + b, 0) }] : [];
    })
    // 많은 순, 같으면 최근에 나온 순
    .sort((a, b) => b.total - a.total || lastHit(b.counts) - lastHit(a.counts))
    .slice(0, top);
  return { cols, rows };
}

function lastHit(counts: number[]) {
  for (let i = counts.length - 1; i >= 0; i--) if (counts[i] > 0) return i;
  return -1;
}

/* ───────── 요인 하나의 전체 모습 (요인 상세) ───────── */

export function entityProfile(allEntries: EntryWithTags[], index: FactorIndex, entityId: string) {
  const byId = new Map(allEntries.filter((e) => !e.risk_flag).map((e) => [e.id, e]));
  const mentions: (FactorMention & { emotion: string })[] = [];
  for (const [entryId, list] of index.byEntry) {
    const entry = byId.get(entryId);
    if (!entry) continue;
    for (const f of list)
      if (f.entity_id === entityId) mentions.push({ entryId, date: entry.entry_date, label: f.label, quote: f.quote, emotion: f.emotion });
  }
  mentions.sort((a, b) => b.date.localeCompare(a.date));
  const emotions = new Map<string, Set<string>>();
  for (const m of mentions) emotions.set(m.emotion, (emotions.get(m.emotion) ?? new Set()).add(m.entryId));
  const entryIds = new Set(mentions.map((m) => m.entryId));
  return {
    mentions,
    entryCount: entryIds.size,
    first: mentions[mentions.length - 1]?.date ?? null,
    last: mentions[0]?.date ?? null,
    emotions: [...emotions.entries()].map(([emotion, s]) => ({ emotion, count: s.size })).sort((a, b) => b.count - a.count),
  };
}
