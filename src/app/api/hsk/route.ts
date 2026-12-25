import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { HskAttemptRow, HskRecentSet, HskSetRow, HskSummary } from "@/lib/types";

const RECENT = 10;

/**
 * GET /api/hsk?level=&section= — 독해 · 듣기 탭 첫 화면에 필요한 것 한 번에 (그 영역 · 급수만):
 * 풀에 남은 세트 수, 누적 정답률(처음 풀이만), 최근 푼 세트(다시 푼 것 포함, 세트마다 마지막 기록 하나).
 */
export const GET = handler(async (req) => {
  const params = new URL(req.url).searchParams;
  const level = Number(params.get("level") ?? 6);
  const section = params.get("section") === "listening" ? "listening" : "reading";
  const { supabase } = await requireUser();

  const [pool, firsts, attempts] = await Promise.all([
    supabase.from("hsk_sets").select("part").eq("section", section).eq("level", level).eq("status", "active").is("served_at", null),
    supabase
      .from("hsk_attempts")
      .select("set_id, correct, total, hsk_sets!inner(level, section)")
      .eq("mode", "first")
      .eq("hsk_sets.level", level)
      .eq("hsk_sets.section", section),
    supabase
      .from("hsk_attempts")
      .select("id, set_id, total, hsk_sets!inner(level, section, status)")
      .eq("hsk_sets.status", "active")
      .eq("hsk_sets.level", level)
      .eq("hsk_sets.section", section)
      .order("created_at", { ascending: false })
      .limit(300),
  ]);
  const err = [pool.error, firsts.error, attempts.error].find(Boolean);
  if (err) return fail(err.message, 500);

  const rows = firsts.data ?? [];
  // 예전 오답노트는 틀린 빈칸만 다시 풀었다. 그 기록은 세트를 푼 것으로 치지 않는다
  const sizes = new Map(rows.map((r) => [r.set_id as string, r.total as number]));
  const latest = new Map<string, { id: string; tries: number }>();
  for (const a of attempts.data ?? []) {
    if (a.total !== sizes.get(a.set_id)) continue;
    const seen = latest.get(a.set_id);
    if (seen) seen.tries++;
    else latest.set(a.set_id, { id: a.id, tries: 1 });
  }
  const top = [...latest.values()].slice(0, RECENT);

  let recent: HskRecentSet[] = [];
  if (top.length) {
    const { data, error } = await supabase
      .from("hsk_attempts")
      .select("*, hsk_sets!inner(*)")
      .in("id", top.map((t) => t.id));
    if (error) return fail(error.message, 500);
    const byId = new Map(((data ?? []) as Array<HskAttemptRow & { hsk_sets: HskSetRow }>).map((a) => [a.id, a]));
    recent = top.flatMap((t) => {
      const a = byId.get(t.id);
      return a ? [{ ...a, tries: t.tries }] : [];
    });
  }

  return json<HskSummary>({
    pools: (pool.data ?? []).reduce<Record<string, number>>((acc, r) => {
      acc[r.part] = (acc[r.part] ?? 0) + 1;
      return acc;
    }, {}),
    stats: {
      sets: rows.length,
      correct: rows.reduce((a, r) => a + r.correct, 0),
      total: rows.reduce((a, r) => a + r.total, 0),
    },
    recent,
  });
});
