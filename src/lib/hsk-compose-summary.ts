import type { SupabaseClient } from "@supabase/supabase-js";
import type { HskEssayWithSet, HskWritingSummary } from "@/lib/types";

/**
 * 쓰기 · 말하기 탭 첫 화면: 풀에 남은 세트 수(부분별), 처음 낸 답의 평균 · 최고 점수,
 * 최근에 낸 답 (다시 하기 포함, 채점 결과째). 답은 둘 다 hsk_essays 에 있어 세트의 영역으로 가른다.
 */
export async function composeSummary(
  supabase: SupabaseClient,
  section: "writing" | "speaking",
  level: number,
): Promise<{ data: HskWritingSummary } | { error: string }> {
  const [pool, firsts, recent] = await Promise.all([
    supabase.from("hsk_sets").select("part").eq("section", section).eq("level", level).eq("status", "active").is("served_at", null),
    supabase
      .from("hsk_essays")
      .select("score, hsk_sets!inner(level, status, section)")
      .eq("mode", "first")
      .eq("hsk_sets.section", section)
      .eq("hsk_sets.level", level)
      .eq("hsk_sets.status", "active"),
    supabase
      .from("hsk_essays")
      .select("*, hsk_sets!inner(*)")
      .eq("hsk_sets.section", section)
      .eq("hsk_sets.status", "active")
      .eq("hsk_sets.level", level)
      .order("created_at", { ascending: false })
      .limit(12),
  ]);
  const err = [pool.error, firsts.error, recent.error].find(Boolean);
  if (err) return { error: err.message };

  const scores = (firsts.data ?? []).map((r) => r.score as number);
  return {
    data: {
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
    },
  };
}
