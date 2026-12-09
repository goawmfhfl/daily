import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchHabits } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import { generateNoteInsight } from "@/lib/ai/habit-note-insight";
import { NOTE_INSIGHT_LIMIT, isVisibleNote, noteInsightMin, noteSig } from "@/lib/habit-note";
import type { HabitCheckRow, HabitNoteInsightResponse, HabitNoteInsightRow } from "@/lib/types";

export const maxDuration = 120;

const Scope = z.union([z.literal("all"), z.string().uuid()]);

/** 그 범위의 최근 메모 (돌아보기가 읽는 만큼) */
async function load(supabase: SupabaseClient, scope: string) {
  let q = supabase
    .from("habit_checks")
    .select("*")
    .or("done.eq.true,missed.eq.true")
    .not("note", "is", null)
    .order("entry_date", { ascending: false })
    .limit(NOTE_INSIGHT_LIMIT);
  if (scope !== "all") q = q.eq("habit_id", scope);
  const { data, error } = await q;
  if (error) throw error;
  const notes = ((data ?? []) as HabitCheckRow[]).filter(isVisibleNote);
  return { notes, sig: noteSig(notes) };
}

/** 정리한 뒤로 남기거나 고친 메모 수 */
function freshSince(notes: HabitCheckRow[], since: string) {
  return notes.filter((n) => n.noted_at && n.noted_at > since).length;
}

/** GET /api/habit-notes/insight?scope=all|활동id — 저장된 돌아보기 (없으면 만들지 않는다) */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const scope = Scope.safeParse(new URL(req.url).searchParams.get("scope"));
  if (!scope.success) return fail("범위가 올바르지 않습니다.");

  const { notes, sig } = await load(supabase, scope.data);
  const { data: cached } = await supabase
    .from("habit_note_insights")
    .select("*")
    .eq("scope", scope.data)
    .maybeSingle<HabitNoteInsightRow>();
  if (cached) {
    return json<HabitNoteInsightResponse>({
      status: "ok",
      insight: cached,
      stale: cached.source_sig !== sig,
      fresh: freshSince(notes, cached.created_at),
    });
  }
  const min = noteInsightMin(scope.data);
  if (notes.length < min) return json<HabitNoteInsightResponse>({ status: "few", min, count: notes.length });
  if (!hasOpenAI()) return json<HabitNoteInsightResponse>({ status: "no_ai" });
  return json<HabitNoteInsightResponse>({ status: "none", count: notes.length });
});

/** POST /api/habit-notes/insight { scope } — 그 범위 메모를 (다시) 정리한다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const body = z.object({ scope: Scope }).safeParse(await req.json().catch(() => ({})));
  if (!body.success) return fail("범위가 올바르지 않습니다.");
  if (!hasOpenAI()) return json<HabitNoteInsightResponse>({ status: "no_ai" });
  const { scope } = body.data;

  const [{ notes, sig }, habits] = await Promise.all([load(supabase, scope), fetchHabits(supabase)]);
  const min = noteInsightMin(scope);
  if (notes.length < min) return json<HabitNoteInsightResponse>({ status: "few", min, count: notes.length });
  if (scope !== "all" && !habits.some((h) => h.id === scope)) return fail("활동을 찾지 못했어요.", 404);

  const { content, model } = await generateNoteInsight(notes, habits);
  const { data: insight, error } = await supabase
    .from("habit_note_insights")
    .upsert(
      {
        user_id: user.id,
        scope,
        habit_id: scope === "all" ? null : scope,
        content_json: content,
        model,
        note_count: notes.length,
        source_sig: sig,
        created_at: new Date().toISOString(),
      },
      { onConflict: "user_id,scope" },
    )
    .select("*")
    .single<HabitNoteInsightRow>();
  if (error || !insight) return fail(error?.message ?? "저장하지 못했어요.", 500);
  return json<HabitNoteInsightResponse>({ status: "ok", insight, stale: false, fresh: 0 });
});
