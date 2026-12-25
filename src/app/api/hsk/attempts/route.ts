import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { HskAttemptRow, HskSetRow } from "@/lib/types";

const Body = z.object({
  set_id: z.string().uuid(),
  /** 처음 풀이 / 푼 세트를 처음부터 다시 (정답률 통계에는 처음 풀이만 센다) */
  mode: z.enum(["first", "retry"]),
  /** 빈칸 번호 → 고른 보기 (모든 빈칸) */
  selected: z.record(z.string().regex(/^\d+$/), z.number().int().min(0).max(5)),
  duration_sec: z.number().int().min(0).max(24 * 3600).optional(),
});

/** POST /api/hsk/attempts — 채점은 서버에서 하고 푼 기록을 남긴다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { set_id, mode, selected, duration_sec } = parsed.data;

  const { data: set } = await supabase.from("hsk_sets").select("*").eq("id", set_id).maybeSingle<HskSetRow>();
  if (!set) return fail("세트를 찾을 수 없습니다.", 404);

  const graded = set.blanks
    .filter((b) => String(b.no) in selected)
    .map((b) => ({ no: b.no, selected: selected[String(b.no)], answer: b.answer, correct: selected[String(b.no)] === b.answer }));
  if (graded.length !== set.blanks.length) return fail("모든 빈칸을 골라 주세요.");

  const { data: attempt, error } = await supabase
    .from("hsk_attempts")
    .insert({
      user_id: user.id,
      set_id,
      mode,
      selected,
      correct: graded.filter((g) => g.correct).length,
      total: graded.length,
      duration_sec: duration_sec ?? null,
    })
    .select("*")
    .single<HskAttemptRow>();
  if (error || !attempt) return fail(error?.message ?? "저장하지 못했습니다.", 500);

  return json({ attempt, graded });
});
