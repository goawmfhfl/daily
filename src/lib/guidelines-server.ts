import type { SupabaseClient } from "@supabase/supabase-js";
import type { ReportContent, ReportRow } from "@/lib/types";
import {
  ACTIVE_CAP,
  MISS_LIMIT,
  compareGuidelines,
  deriveGuidelines,
  sameActionKey,
  type GuidelineChange,
  type GuidelineEventRow,
  type GuidelineKind,
  type GuidelineRow,
  type GuidelineRunRow,
  type GuidelinesData,
} from "@/lib/guidelines";

/** 행동 지침 저장 · 반영 · 정리 (docs/behavior-guidelines.md) */

export async function loadGuidelines(supabase: SupabaseClient): Promise<GuidelinesData> {
  const [g, e, r] = await Promise.all([
    supabase.from("behavior_guidelines").select("*").order("created_at"),
    supabase.from("guideline_events").select("*").order("created_at"),
    supabase.from("guideline_runs").select("*").order("created_at"),
  ]);
  if (g.error) throw g.error;
  if (e.error) throw e.error;
  if (r.error) throw r.error;
  return {
    guidelines: (g.data ?? []) as GuidelineRow[],
    events: (e.data ?? []) as GuidelineEventRow[],
    runs: (r.data ?? []) as GuidelineRunRow[],
  };
}

type ReportPeriod = Pick<ReportRow, "id" | "period_start" | "period_end" | "created_at">;
type PendingEvent = { change: GuidelineChange; action: string; note: string };

function eventRow(userId: string, report: ReportPeriod, guidelineId: string, ev: PendingEvent) {
  return {
    user_id: userId,
    guideline_id: guidelineId,
    report_id: report.id,
    change: ev.change,
    action: ev.action,
    note: ev.note,
    period_start: report.period_start,
    period_end: report.period_end,
  };
}

async function insertEvents(supabase: SupabaseClient, rows: ReturnType<typeof eventRow>[]) {
  if (!rows.length) return;
  const { error } = await supabase
    .from("guideline_events")
    .upsert(rows, { onConflict: "guideline_id,report_id", ignoreDuplicates: true });
  if (error) throw error;
}

/**
 * 리포트 하나를 지침에 반영한다. 리포트 모델이 내린 판단(guideline_review · builds_on)을 코드가 적용한다.
 * 같은 리포트는 한 번만 반영한다.
 */
export async function applyReportToGuidelines(
  supabase: SupabaseClient,
  userId: string,
  report: ReportRow,
  content: ReportContent,
) {
  const { data: done } = await supabase.from("guideline_runs").select("report_id").eq("report_id", report.id).maybeSingle();
  if (done) return;

  const data = await loadGuidelines(supabase);
  const byId = new Map(data.guidelines.map((g) => [g.id, g]));
  const events = new Map<string, PendingEvent>();
  const updates = new Map<string, Partial<GuidelineRow>>();

  // 1) 쌓인 지침 점검
  for (const r of content.guideline_review ?? []) {
    const g = byId.get(r.guideline_id);
    if (!g || g.status !== "active") continue;
    const note = r.note.trim();
    if (r.verdict === "confirmed") events.set(g.id, { change: "confirmed", action: g.action, note });
    else if (r.verdict === "contradicted") events.set(g.id, { change: "contradicted", action: g.action, note });
    else if (r.verdict === "retire") {
      events.set(g.id, { change: "retired", action: g.action, note });
      updates.set(g.id, { status: "retired", retired_reason: note || "리포트에서 더는 맞지 않는다고 봄" });
    }
  }

  // 2) 이번 리포트의 권하는 · 피해야 할 행동: 기존 지침을 다듬은 것이면 그 지침으로, 아니면 새 지침
  const items = [
    ...(content.next_step.recommended ?? []).map((x) => ({ ...x, kind: "do" as const })),
    ...(content.next_step.avoid ?? []).map((x) => ({ ...x, kind: "avoid" as const })),
  ].filter((x) => x.action.trim());
  const fresh = new Map<string, { kind: GuidelineKind; action: string; why: string }>();
  for (const it of items) {
    const key = sameActionKey(it.action);
    let g = it.guideline_id ? byId.get(it.guideline_id) : undefined;
    if (g && g.kind !== it.kind) g = undefined;
    if (!g) {
      const same = data.guidelines.filter((x) => x.kind === it.kind && sameActionKey(x.action) === key);
      g = same.find((x) => x.status === "active") ?? same[0];
    }
    if (g) {
      events.set(g.id, { change: g.status === "retired" ? "revived" : "confirmed", action: it.action, note: it.why });
      updates.set(g.id, { action: it.action, why: it.why, status: "active", retired_reason: null });
    } else if (!fresh.has(`${it.kind}:${key}`)) {
      fresh.set(`${it.kind}:${key}`, { kind: it.kind, action: it.action, why: it.why });
    }
  }

  const now = new Date().toISOString();
  for (const [id, u] of updates) {
    const { error } = await supabase.from("behavior_guidelines").update({ ...u, updated_at: now }).eq("id", id);
    if (error) throw error;
  }
  const rows = [...events].map(([id, ev]) => eventRow(userId, report, id, ev));
  if (fresh.size) {
    const { data: inserted, error } = await supabase
      .from("behavior_guidelines")
      .insert([...fresh.values()].map((f) => ({ user_id: userId, kind: f.kind, action: f.action, why: f.why })))
      .select("*");
    if (error) throw error;
    for (const g of (inserted ?? []) as GuidelineRow[]) {
      rows.push(eventRow(userId, report, g.id, { change: "new", action: g.action, note: g.why }));
    }
  }
  await insertEvents(supabase, rows);

  const { error: runError } = await supabase.from("guideline_runs").insert({
    report_id: report.id,
    user_id: userId,
    source: "report",
    period_start: report.period_start,
    period_end: report.period_end,
    created_at: report.created_at,
  });
  if (runError && runError.code !== "23505") throw runError;

  await tidyGuidelines(supabase, userId, report);
}

/**
 * 정리 규칙: 오래 확인되지 않은 지침과 종류마다 ACTIVE_CAP 을 넘는 지침을 정리한다.
 * 정리 기록은 가장 최근에 반영한 리포트에 남긴다 (이미 그 리포트의 판단이 있으면 상태만 바꾼다).
 */
export async function tidyGuidelines(supabase: SupabaseClient, userId: string, latest: ReportPeriod) {
  const data = await loadGuidelines(supabase);
  const active = deriveGuidelines(data).filter((v) => v.status === "active");
  const retire = new Map<string, string>();
  for (const v of active) {
    if (v.misses >= MISS_LIMIT) retire.set(v.id, `최근 리포트 ${v.misses}번 동안 기록에서 다시 확인되지 않음`);
  }
  for (const kind of ["do", "avoid"] as const) {
    const left = active.filter((v) => v.kind === kind && !retire.has(v.id)).sort(compareGuidelines);
    for (const v of left.slice(ACTIVE_CAP)) retire.set(v.id, "더 자주 확인된 지침이 많아 뒤로 물림");
  }
  if (!retire.size) return;

  const now = new Date().toISOString();
  const hasEvent = new Set(data.events.filter((e) => e.report_id === latest.id).map((e) => e.guideline_id));
  const byId = new Map(active.map((v) => [v.id, v]));
  for (const [id, reason] of retire) {
    const { error } = await supabase
      .from("behavior_guidelines")
      .update({ status: "retired", retired_reason: reason, updated_at: now })
      .eq("id", id);
    if (error) throw error;
  }
  await insertEvents(
    supabase,
    [...retire]
      .filter(([id]) => !hasEvent.has(id))
      .map(([id, reason]) => eventRow(userId, latest, id, { change: "retired", action: byId.get(id)!.action, note: reason })),
  );
}

/** 지난 리포트로 다시 만들기: AI 가 묶은 결과를 저장한다 (지금 지침은 모두 지우고) */
export async function saveRebuiltGuidelines(
  supabase: SupabaseClient,
  userId: string,
  reports: ReportRow[],
  groups: {
    kind: GuidelineKind;
    action: string;
    why: string;
    /** 이 지침을 뒷받침한 리포트별 원래 항목 (리포트 순서대로) */
    support: { report: ReportRow; action: string; why: string }[];
  }[],
) {
  const del = await supabase.from("behavior_guidelines").delete().eq("user_id", userId);
  if (del.error) throw del.error;
  const delRuns = await supabase.from("guideline_runs").delete().eq("user_id", userId);
  if (delRuns.error) throw delRuns.error;

  // id 를 미리 정해 두어 이벤트를 돌려받은 순서에 기대지 않고 잇는다
  const kept = groups.filter((g) => g.support.length).map((g) => ({ ...g, id: crypto.randomUUID() }));
  if (kept.length) {
    const { error } = await supabase
      .from("behavior_guidelines")
      .insert(kept.map((g) => ({ id: g.id, user_id: userId, kind: g.kind, action: g.action, why: g.why })));
    if (error) throw error;
    await insertEvents(
      supabase,
      kept.flatMap((g) =>
        g.support.map((s, j) =>
          eventRow(userId, s.report, g.id, { change: j === 0 ? "new" : "confirmed", action: s.action, note: s.why }),
        ),
      ),
    );
  }

  if (reports.length) {
    const { error } = await supabase.from("guideline_runs").insert(
      reports.map((r) => ({
        report_id: r.id,
        user_id: userId,
        source: "rebuild",
        period_start: r.period_start,
        period_end: r.period_end,
        created_at: r.created_at,
      })),
    );
    if (error) throw error;
    await tidyGuidelines(supabase, userId, reports[reports.length - 1]);
  }
}
