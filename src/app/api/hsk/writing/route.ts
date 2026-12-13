import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { HskEssayWithSet, HskWritingSummary } from "@/lib/types";

/**
 * GET /api/hsk/writing?level= — 쓰기 탭 첫 화면: 풀에 남은 세트 수(부분별), 처음 쓴 글의 평균 · 최고 점수,
 * 최근에 쓴 글 (다시 쓰기 포함, 채점 결과째).
 */
export const GET = handler(async (req) => {
  const level = Number(new URL(req.url).searchParams.get("level") ?? 5);
  const { supabase } = await requireUser();

  const [pool, firsts, recent] = await Promise.all([
    supabase.from("hsk_sets").select("part").eq("section", "writing").eq("level", level).eq("status", "active").is("served_at", null),
    supabase
      .from("hsk_essays")
      .select("score, hsk_sets!inner(level, status)")
      .eq("mode", "first")
      .eq("hsk_sets.level", level)
      .eq("hsk_sets.status", "active"),
    supabase
      .from("hsk_essays")
      .select("*, hsk_sets!inner(*)")
      .eq("hsk_sets.status", "active")
      .eq("hsk_sets.level", level)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);
  const err = [pool.error, firsts.error, recent.error].find(Boolean);
  if (err) return fail(err.message, 500);

  const scores = (firsts.data ?? []).map((r) => r.score as number);
  return json<HskWritingSummary>({
    pools: (pool.data ?? []).reduce<Record<string, number>>((acc, r) => {
      acc[r.part] = (acc[r.part] ?? 0) + 1;
      return acc;
    }, {}),
    stats: {
      essays: scores.length,
      average: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null,
      best: scores.length ? Math.max(...scores) : null,
    },
    recent: (recent.data ?? []) as HskEssayWithSet[],
  });
});
