import { z } from "zod";
import { format, parseISO, subDays } from "date-fns";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchEntries, fetchHabits, fetchHabitChecks } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import { deriveGuidelines } from "@/lib/guidelines";
import { loadGuidelines } from "@/lib/guidelines-server";
import { buildTodayInput, TODAY_MIN_ENTRIES, TODAY_WINDOW_DAYS } from "@/lib/today-patterns";
import { generateToday } from "@/lib/ai/today";
import type { EntryFactorRow, FactorEntityRow, TodayMessageRow, TodayResponse } from "@/lib/types";

export const maxDuration = 120;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * "오늘의 나" (docs/today-message.md)
 * - 하루에 한 번 만들어 저장해 두고, 같은 날 다시 열면 저장본을 돌려준다
 * - 가장 최근에 기록한 날에 위기 표시가 있으면 분석하지 않고 안부만 (어제의 나와 같은 원칙)
 * - 최근 8주 기록이 적으면 패턴을 말하지 않는다
 */
async function todayMessage(supabase: SupabaseClient, userId: string, today: string, force: boolean): Promise<TodayResponse> {
  const { data: last, error: lastErr } = await supabase
    .from("entries")
    .select("entry_date")
    .lt("entry_date", today)
    .order("entry_date", { ascending: false })
    .limit(1)
    .maybeSingle<{ entry_date: string }>();
  if (lastErr) throw lastErr;
  if (last) {
    const lastDay = await fetchEntries(supabase, { from: last.entry_date, to: last.entry_date });
    const risk = lastDay.find((e) => e.risk_flag);
    if (risk) return { status: "care", entry_id: risk.id };
  }

  if (!force) {
    const { data: cached } = await supabase
      .from("today_messages")
      .select("*")
      .eq("target_date", today)
      .maybeSingle<TodayMessageRow>();
    if (cached) return { status: "ok", message: cached };
  }

  const from = format(subDays(parseISO(today), TODAY_WINDOW_DAYS), "yyyy-MM-dd");
  const yesterday = format(subDays(parseISO(today), 1), "yyyy-MM-dd");
  const entries = (await fetchEntries(supabase, { from, to: yesterday, ascending: true })).filter((e) => !e.risk_flag);
  if (entries.length < TODAY_MIN_ENTRIES) return { status: "few", count: entries.length, min: TODAY_MIN_ENTRIES };
  if (!hasOpenAI()) return { status: "no_ai" };

  const [factors, entities, habits, checks, guidelines, recent] = await Promise.all([
    supabase.from("entry_factors").select("*").limit(50000),
    supabase.from("factor_entities").select("*"),
    fetchHabits(supabase),
    fetchHabitChecks(supabase, { from, to: yesterday }),
    // 리포트마다 쌓인 행동 지침 (읽기 실패는 지침 없이)
    loadGuidelines(supabase)
      .then(deriveGuidelines)
      .catch((e) => {
        console.error("[today] guidelines load failed", e);
        return [];
      }),
    supabase.from("today_messages").select("*").lt("target_date", today).order("target_date", { ascending: false }).limit(3),
  ]);
  if (factors.error) throw factors.error;
  if (entities.error) throw entities.error;
  if (recent.error) throw recent.error;

  const data = buildTodayInput({
    today,
    entries,
    factors: (factors.data ?? []) as EntryFactorRow[],
    entities: (entities.data ?? []) as FactorEntityRow[],
    habits,
    checks,
  });
  const { content, model } = await generateToday({
    today,
    data,
    guidelines,
    recent: (recent.data ?? []) as TodayMessageRow[],
  });

  const { data: message, error } = await supabase
    .from("today_messages")
    .upsert(
      {
        user_id: userId,
        target_date: today,
        content_json: content,
        model,
        entry_count: entries.length,
        created_at: new Date().toISOString(),
      },
      { onConflict: "user_id,target_date" },
    )
    .select("*")
    .single<TodayMessageRow>();
  if (error || !message) throw new Error(error?.message ?? "오늘의 나 저장 실패");
  return { status: "ok", message };
}

/** GET /api/today?today=yyyy-MM-dd — 오늘의 나 (없으면 만든다) */
export const GET = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const today = new URL(req.url).searchParams.get("today") ?? "";
  if (!DATE.test(today)) return fail("today 형식이 올바르지 않습니다.");
  return json<TodayResponse>(await todayMessage(supabase, user.id, today, false));
});

const Body = z.object({ today: z.string().regex(DATE) });

/** POST /api/today { today } — 지금까지 기록으로 다시 분석 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("today 형식이 올바르지 않습니다.");
  return json<TodayResponse>(await todayMessage(supabase, user.id, parsed.data.today, true));
});
