import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { saveEntrySummary } from "@/lib/ai/summary";
import type { EntryRow } from "@/lib/types";

export const maxDuration = 60;

/** POST /api/entries/:id/summary — 이 기록의 핵심 요약을 (다시) 만든다 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 없어 요약을 만들 수 없어요.", 400);

  const { data: entry } = await supabase
    .from("entries")
    .select("id, content, mode, risk_flag")
    .eq("id", id)
    .maybeSingle<Pick<EntryRow, "id" | "content" | "mode" | "risk_flag">>();
  if (!entry) return fail("기록을 찾을 수 없습니다.", 404);
  if (entry.risk_flag) return fail("분석에서 뺀 기록은 요약하지 않아요.", 400);

  const summary = await saveEntrySummary(supabase, entry);
  if (!summary) return fail("요약을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.", 502);
  return json({ summary });
});
