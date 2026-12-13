import { handler, requireUser, json, fail } from "@/lib/api-server";
import { composeSummary } from "@/lib/hsk-compose-summary";

/**
 * GET /api/hsk/speaking?level= — 말하기 탭 첫 화면: 풀에 남은 문제 수(부분별), 처음 낸 답의 평균 · 최고 점수,
 * 최근에 낸 답 (다시 답하기 포함, 채점 결과째).
 */
export const GET = handler(async (req) => {
  const level = Number(new URL(req.url).searchParams.get("level") ?? 5);
  const { supabase } = await requireUser();
  const r = await composeSummary(supabase, "speaking", level);
  return "error" in r ? fail(r.error, 500) : json(r.data);
});
