import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchTodos } from "@/lib/data";
import { generateTodoInsight } from "@/lib/ai/todo";
import { hasOpenAI } from "@/lib/openai";
import { TODO_INSIGHT_LIMIT, TODO_INSIGHT_MIN, TODO_WINDOW_DAYS, todoSig, todoStats, todosInPeriod } from "@/lib/todo-stats";
import { addDaysKey } from "@/lib/utils";
import type { TodoInsightResponse, TodoInsightRow } from "@/lib/types";

export const maxDuration = 120;

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** 최근 8주 할 일 가운데 결과가 나온 것 (앞으로 할 일은 읽지 않는다) */
async function load(supabase: SupabaseClient, today: string) {
  const from = addDaysKey(today, -(TODO_WINDOW_DAYS - 1));
  const list = todosInPeriod(await fetchTodos(supabase, { from }), from, today).filter(
    (t) => t.status !== "open" || t.due_date < today || t.moves.length > 0,
  );
  return { from, list, sig: todoSig(list) };
}

/** GET /api/todos/insight?today= — 저장된 돌아보기 (없으면 만들지 않는다) */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const today = DateKey.safeParse(new URL(req.url).searchParams.get("today"));
  if (!today.success) return fail("날짜가 올바르지 않습니다.");
  const [{ list, sig }, { data: cached }] = await Promise.all([
    load(supabase, today.data),
    supabase.from("todo_insights").select("*").maybeSingle<TodoInsightRow>(),
  ]);
  if (cached) return json<TodoInsightResponse>({ status: "ok", insight: cached, stale: cached.source_sig !== sig });
  if (list.length < TODO_INSIGHT_MIN) return json<TodoInsightResponse>({ status: "few", min: TODO_INSIGHT_MIN, count: list.length });
  if (!hasOpenAI()) return json<TodoInsightResponse>({ status: "no_ai" });
  return json<TodoInsightResponse>({ status: "none", count: list.length });
});

/** POST /api/todos/insight { today } — (다시) 정리한다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const body = z.object({ today: DateKey }).safeParse(await req.json().catch(() => ({})));
  if (!body.success) return fail("날짜가 올바르지 않습니다.");
  if (!hasOpenAI()) return json<TodoInsightResponse>({ status: "no_ai" });
  const { today } = body.data;
  const { from, list, sig } = await load(supabase, today);
  if (list.length < TODO_INSIGHT_MIN) return json<TodoInsightResponse>({ status: "few", min: TODO_INSIGHT_MIN, count: list.length });

  const recent = [...list].sort((a, b) => a.origin_date.localeCompare(b.origin_date)).slice(-TODO_INSIGHT_LIMIT);
  const { content, model } = await generateTodoInsight(recent, todoStats(list, from, today), today);
  const { data: insight, error } = await supabase
    .from("todo_insights")
    .upsert({
      user_id: user.id,
      content_json: content,
      model,
      todo_count: recent.length,
      source_sig: sig,
      created_at: new Date().toISOString(),
    })
    .select("*")
    .single<TodoInsightRow>();
  if (error || !insight) return fail(error?.message ?? "저장하지 못했어요.", 500);
  return json<TodoInsightResponse>({ status: "ok", insight, stale: false });
});
