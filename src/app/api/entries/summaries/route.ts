import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { saveEntrySummary } from "@/lib/ai/summary";
import type { EntryRow, SummaryBackfillResponse } from "@/lib/types";

// 기록 하나를 요약하는 데 2~5초. 한 번에 12개를 4개씩 나란히
export const maxDuration = 120;
const LIMIT = 12;
const PARALLEL = 4;

type Todo = Pick<EntryRow, "id" | "content" | "mode">;

/** POST /api/entries/summaries — 요약이 없는 지난 기록을 몇 개씩 요약한다 (최근 기록부터) */
export const POST = handler(async () => {
  const { supabase } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 없어 요약을 만들 수 없어요.", 400);

  const { data, error } = await supabase
    .from("entries")
    .select("id, content, mode")
    .is("summary", null)
    .eq("risk_flag", false)
    .order("entry_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(LIMIT);
  if (error) return fail(error.message, 500);

  const todo = (data ?? []) as Todo[];
  const done: SummaryBackfillResponse["done"] = [];
  for (let i = 0; i < todo.length; i += PARALLEL) {
    const batch = todo.slice(i, i + PARALLEL);
    const out = await Promise.all(batch.map((e) => saveEntrySummary(supabase, e)));
    out.forEach((summary, k) => summary && done.push({ id: batch[k].id, summary }));
  }

  const { count } = await supabase
    .from("entries")
    .select("id", { count: "exact", head: true })
    .is("summary", null)
    .eq("risk_flag", false);
  return json<SummaryBackfillResponse>({ done, pending: count ?? 0 });
});
