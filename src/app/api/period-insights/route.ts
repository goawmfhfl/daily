import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchEntries } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import { generatePeriodInsight, PERIOD_MIN_ENTRIES } from "@/lib/ai/period-insight";
import { aggregatePeriod, buildFactorIndex, periodEndOf, periodStartOf, shiftPeriod } from "@/lib/emotion-timeline";
import type { EntryFactorRow, FactorEntityRow, PeriodInsightResponse, PeriodInsightRow, PeriodKind } from "@/lib/types";

export const maxDuration = 120;

const Query = z.object({
  period: z.enum(["week", "month"]),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const maxOf = (xs: string[]) => xs.reduce((m, x) => (x > m ? x : m), "");

/** 그 기간을 화면과 같은 방식으로 센다 (새로·늘어남을 보려고 지난 몇 기간도 함께 읽는다) */
async function load(supabase: SupabaseClient, period: PeriodKind, raw: string) {
  const start = periodStartOf(raw, period);
  const end = periodEndOf(start, period);
  const lookStart = shiftPeriod(start, period, period === "week" ? -4 : -3);
  const [entries, factors, entities] = await Promise.all([
    fetchEntries(supabase, { from: lookStart, to: end }),
    supabase.from("entry_factors").select("*").limit(50000),
    supabase.from("factor_entities").select("*"),
  ]);
  if (factors.error) throw factors.error;
  if (entities.error) throw entities.error;
  const index = buildFactorIndex((factors.data ?? []) as EntryFactorRow[], (entities.data ?? []) as FactorEntityRow[]);
  const stats = aggregatePeriod(entries, index, period, start);
  // 그 기간 기록·요인이 바뀌었는지 판단하는 지문
  const ids = new Set(stats.entries.map((e) => e.id));
  const own = ((factors.data ?? []) as EntryFactorRow[]).filter((f) => ids.has(f.entry_id));
  const sig = [stats.entries.length, maxOf(stats.entries.map((e) => e.updated_at)), own.length, maxOf(own.map((f) => f.created_at))].join("|");
  return { start, stats, sig };
}

/** GET /api/period-insights?period=week&start=yyyy-MM-dd — 저장된 이야기 (없으면 만들지 않는다) */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const sp = new URL(req.url).searchParams;
  const q = Query.safeParse({ period: sp.get("period"), start: sp.get("start") });
  if (!q.success) return fail("기간 형식이 올바르지 않습니다.");

  const { start, stats, sig } = await load(supabase, q.data.period, q.data.start);
  const min = PERIOD_MIN_ENTRIES[q.data.period];
  const { data: cached } = await supabase
    .from("period_insights")
    .select("*")
    .eq("period", q.data.period)
    .eq("period_start", start)
    .maybeSingle<PeriodInsightRow>();
  if (cached) return json<PeriodInsightResponse>({ status: "ok", insight: cached, stale: cached.source_sig !== sig });
  if (stats.entries.length < min) return json<PeriodInsightResponse>({ status: "few", min, count: stats.entries.length });
  if (!hasOpenAI()) return json<PeriodInsightResponse>({ status: "no_ai" });
  return json<PeriodInsightResponse>({ status: "none" });
});

/** POST /api/period-insights { period, start } — 그 기간 이야기를 (다시) 쓴다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const q = Query.safeParse(await req.json().catch(() => ({})));
  if (!q.success) return fail("기간 형식이 올바르지 않습니다.");
  if (!hasOpenAI()) return json<PeriodInsightResponse>({ status: "no_ai" });

  const { start, stats, sig } = await load(supabase, q.data.period, q.data.start);
  const min = PERIOD_MIN_ENTRIES[q.data.period];
  if (stats.entries.length < min) return json<PeriodInsightResponse>({ status: "few", min, count: stats.entries.length });

  const { data: prev } = await supabase
    .from("period_insights")
    .select("content_json")
    .eq("period", q.data.period)
    .eq("period_start", shiftPeriod(start, q.data.period, -1))
    .maybeSingle<Pick<PeriodInsightRow, "content_json">>();

  const { content, model } = await generatePeriodInsight(stats, prev?.content_json.overview ?? null);
  const { data: insight, error } = await supabase
    .from("period_insights")
    .upsert(
      {
        user_id: user.id,
        period: q.data.period,
        period_start: start,
        content_json: content,
        model,
        entry_count: stats.entries.length,
        source_sig: sig,
        created_at: new Date().toISOString(),
      },
      { onConflict: "user_id,period,period_start" },
    )
    .select("*")
    .single<PeriodInsightRow>();
  if (error || !insight) return fail(error?.message ?? "이야기 저장 실패", 500);
  return json<PeriodInsightResponse>({ status: "ok", insight, stale: false });
});
