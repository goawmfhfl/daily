import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { DateKey, dbFail } from "@/lib/dream-api";
import { periodStart } from "@/lib/dream-progress";
import type { DreamReviewRow } from "@/lib/types";

const Body = z.object({
  board_id: z.string().uuid(),
  period: z.enum(["week", "month"]),
  period_start: DateKey,
  focus_cell_ids: z.array(z.string().uuid()).max(3).optional(),
  /** 카테고리 id → 1~10 (null 이면 지움) */
  scores: z.record(z.string().uuid(), z.number().int().min(1).max(10).nullable()).optional(),
  /** 카테고리 id → 한 줄 (빈 문자열이면 지움) */
  notes: z.record(z.string().uuid(), z.string().trim().max(120)).optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

/**
 * PUT /api/dream/reviews — 주·월 돌아보기 저장. 보낸 항목만 바꾸고 나머지는 둔다.
 * 점수·한 줄은 카테고리별로 합친다 (한 카테고리만 고쳐도 다른 카테고리 것은 그대로).
 */
export const PUT = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const b = parsed.data;
  const start = periodStart(b.period, b.period_start);
  const { data: cur } = await supabase
    .from("dream_reviews")
    .select("*")
    .eq("board_id", b.board_id)
    .eq("period", b.period)
    .eq("period_start", start)
    .maybeSingle<DreamReviewRow>();

  const scores: Record<string, number> = { ...(cur?.scores ?? {}) };
  for (const [k, v] of Object.entries(b.scores ?? {})) {
    if (v === null) delete scores[k];
    else scores[k] = v;
  }
  const notes: Record<string, string> = { ...(cur?.notes ?? {}) };
  for (const [k, v] of Object.entries(b.notes ?? {})) {
    if (!v) delete notes[k];
    else notes[k] = v;
  }
  const row = {
    user_id: user.id,
    board_id: b.board_id,
    period: b.period,
    period_start: start,
    focus_cell_ids: b.focus_cell_ids ?? cur?.focus_cell_ids ?? [],
    scores,
    notes,
    note: b.note !== undefined ? b.note || null : (cur?.note ?? null),
  };
  const { data, error } = await supabase
    .from("dream_reviews")
    .upsert(row, { onConflict: "user_id,board_id,period,period_start" })
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ review: data });
});
