import { handler, requireUser, json, fail } from "@/lib/api-server";
import { composeSummary } from "@/lib/hsk-compose-summary";

/**
 * GET /api/hsk/writing?level= — 쓰기 탭 첫 화면: 풀에 남은 세트 수(부분별), 처음 쓴 글의 평균 · 최고 점수,
 * 최근에 쓴 글 (다시 쓰기 포함, 채점 결과째).
 */
export const GET = handler(async (req) => {
  const level = Number(new URL(req.url).searchParams.get("level") ?? 5);
  const { supabase } = await requireUser();
  const r = await composeSummary(supabase, "writing", level);
  return "error" in r ? fail(r.error, 500) : json(r.data);
});
