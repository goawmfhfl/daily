import { formatDateKo } from "@/lib/utils";

/**
 * 쌓이는 행동 지침 (docs/behavior-guidelines.md).
 * 저장은 지침 · 리포트별 판단(이벤트) · 반영한 리포트뿐이고, 확인 횟수 · 굳어짐 · 놓친 리포트 수는 여기서 센다.
 * 서버(리포트 입력 · 정리)와 대시보드가 같은 셈을 쓴다.
 */

export type GuidelineKind = "do" | "avoid";
export type GuidelineChange = "new" | "confirmed" | "contradicted" | "retired" | "revived";
/** 리포트 모델이 지침 하나에 내리는 판단 */
export type GuidelineVerdict = "confirmed" | "contradicted" | "not_seen" | "retire";

export interface GuidelineRow {
  id: string;
  user_id: string;
  kind: GuidelineKind;
  action: string;
  why: string;
  status: "active" | "retired";
  retired_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuidelineEventRow {
  id: string;
  user_id: string;
  guideline_id: string;
  report_id: string;
  change: GuidelineChange;
  /** 그 리포트 때의 문구 */
  action: string;
  note: string;
  period_start: string;
  period_end: string;
  created_at: string;
}

export interface GuidelineRunRow {
  report_id: string;
  user_id: string;
  source: "report" | "rebuild";
  period_start: string;
  period_end: string;
  /** 리포트를 만든 때 (반영 순서) */
  created_at: string;
}

/** GET /api/guidelines */
export interface GuidelinesData {
  guidelines: GuidelineRow[];
  events: GuidelineEventRow[];
  runs: GuidelineRunRow[];
}

/** 리포트 작업에 실어 두는 [G번호] → 지침 (기록 [#번호] 와 같은 방식) */
export interface GuidelineRef {
  id: string;
  kind: GuidelineKind;
  action: string;
}
export type GuidelineRefs = Record<string, GuidelineRef>;

/** 리포트에 남기는 지침 점검 한 줄 */
export interface GuidelineReviewItem {
  guideline_id: string;
  kind: GuidelineKind;
  /** 점검한 때의 문구 */
  action: string;
  verdict: GuidelineVerdict;
  note: string;
}

/** 마지막으로 확인된 뒤 반영한 리포트가 이만큼 쌓이면 정리한다 */
export const MISS_LIMIT = 4;
/** 종류마다 살아 있는 지침은 이만큼까지 */
export const ACTIVE_CAP = 8;

export const KIND_LABEL: Record<GuidelineKind, string> = { do: "계속할 것", avoid: "피할 것" };

/** settled: 3번 이상 확인 · again: 2번 · new: 1번 */
export type GuidelineLevel = "settled" | "again" | "new";

export const LEVEL_LABEL: Record<GuidelineLevel, string> = { settled: "굳어짐", again: "다시 확인", new: "새로" };

export const CHANGE_LABEL: Record<GuidelineChange, string> = {
  new: "새로 생김",
  confirmed: "다시 확인",
  contradicted: "반대 근거",
  retired: "정리",
  revived: "되살아남",
};

export interface GuidelineView extends GuidelineRow {
  /** 반영 순서대로 */
  events: GuidelineEventRow[];
  supports: number;
  contradictions: number;
  /** 마지막으로 확인된 뒤 반영한 리포트 수 */
  misses: number;
  firstSeen: string | null;
  lastSupport: string | null;
  /** 가장 최근 판단이 반대 근거 */
  shaky: boolean;
  level: GuidelineLevel;
}

const SUPPORT = new Set<GuidelineChange>(["new", "confirmed", "revived"]);

/** 반영한 리포트를 만든 순서로 */
export function orderRuns(runs: GuidelineRunRow[]) {
  return [...runs].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.period_end.localeCompare(b.period_end));
}

const LEVEL_RANK: Record<GuidelineLevel, number> = { settled: 0, again: 1, new: 2 };

/** 굳어진 것 → 많이 확인된 것 → 최근에 확인된 것 */
export function compareGuidelines(a: GuidelineView, b: GuidelineView) {
  return (
    LEVEL_RANK[a.level] - LEVEL_RANK[b.level] ||
    b.supports - a.supports ||
    (b.lastSupport ?? "").localeCompare(a.lastSupport ?? "") ||
    a.created_at.localeCompare(b.created_at)
  );
}

/** 저장된 행을 화면·프롬프트용으로. 뒷받침하던 리포트를 모두 지운 지침은 뺀다 */
export function deriveGuidelines(data: GuidelinesData): GuidelineView[] {
  const runs = orderRuns(data.runs);
  const pos = new Map(runs.map((r, i) => [r.report_id, i]));
  const order = (e: GuidelineEventRow) => pos.get(e.report_id) ?? -1;
  const byGuideline = new Map<string, GuidelineEventRow[]>();
  for (const e of data.events) {
    const list = byGuideline.get(e.guideline_id) ?? [];
    list.push(e);
    byGuideline.set(e.guideline_id, list);
  }

  const views: GuidelineView[] = [];
  for (const g of data.guidelines) {
    const events = (byGuideline.get(g.id) ?? []).sort(
      (a, b) => order(a) - order(b) || a.period_end.localeCompare(b.period_end),
    );
    const supportEvents = events.filter((e) => SUPPORT.has(e.change));
    if (!supportEvents.length) continue;
    const last = supportEvents[supportEvents.length - 1];
    const lastPos = order(last);
    const supports = supportEvents.length;
    views.push({
      ...g,
      events,
      supports,
      contradictions: events.filter((e) => e.change === "contradicted").length,
      misses: lastPos >= 0 ? runs.length - 1 - lastPos : 0,
      firstSeen: supportEvents[0].period_end,
      lastSupport: last.period_end,
      shaky: events[events.length - 1]?.change === "contradicted",
      level: supports >= 3 ? "settled" : supports === 2 ? "again" : "new",
    });
  }
  return views.sort(compareGuidelines);
}

/** 가장 최근에 반영한 리포트와 그 리포트가 바꾼 지침 */
export function latestChanges(data: GuidelinesData, views: GuidelineView[]) {
  const runs = orderRuns(data.runs);
  const run = runs[runs.length - 1];
  if (!run) return null;
  const byId = new Map(views.map((v) => [v.id, v]));
  const changes = data.events
    .filter((e) => e.report_id === run.report_id && byId.has(e.guideline_id))
    .map((e) => ({ event: e, guideline: byId.get(e.guideline_id)! }));
  return { run, changes };
}

/** 같은 행동인지 글자로만 볼 때: 공백·문장부호를 뺀다 */
export function sameActionKey(action: string) {
  return action.replace(/[\s.,·~!?'"“”‘’()[\]\-:;/]/g, "").toLowerCase();
}

const shortDate = (d: string) => formatDateKo(d, "M월 d일");

/** 리포트 입력용: 살아 있는 지침을 [G번호] 로. 없으면 null */
export function guidelinesPrompt(views: GuidelineView[]): { text: string; refs: GuidelineRefs } | null {
  const active = views.filter((v) => v.status === "active");
  if (!active.length) return null;
  const refs: GuidelineRefs = {};
  const lines: string[] = [];
  let n = 0;
  for (const kind of ["do", "avoid"] as const) {
    const list = active.filter((v) => v.kind === kind);
    if (!list.length) continue;
    lines.push(kind === "do" ? "[권하는 행동]" : "[피해야 할 행동]");
    for (const v of list) {
      n += 1;
      refs[n] = { id: v.id, kind: v.kind, action: v.action };
      const seen =
        v.firstSeen && v.lastSupport && v.firstSeen !== v.lastSupport
          ? `${shortDate(v.firstSeen)}~${shortDate(v.lastSupport)}`
          : v.lastSupport
            ? shortDate(v.lastSupport)
            : "";
      const meta = [`확인 ${v.supports}번`, seen, v.contradictions ? `반대 근거 ${v.contradictions}번` : ""]
        .filter(Boolean)
        .join(" · ");
      lines.push(`[G${n}] ${v.action} (${meta})`);
      if (v.why) lines.push(`  이유: ${v.why}`);
      const lastContra = [...v.events].reverse().find((e) => e.change === "contradicted");
      if (lastContra?.note) lines.push(`  최근 반대 근거: ${lastContra.note}`);
    }
  }
  return { text: lines.join("\n"), refs };
}
