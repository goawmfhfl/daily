import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { liveCategory, normCell } from "@/lib/dream-server";
import { CellFields, HabitLink, Slot, dbFail } from "@/lib/dream-api";
import { applyHabitLink } from "@/lib/dream-habit";
import type { DreamCellRow } from "@/lib/types";

const Body = CellFields.extend({
  category_id: z.string().uuid(),
  position: Slot,
  habit: HabitLink.optional(),
});

/**
 * POST /api/dream/cells — 실천 칸 만들기.
 * 반복 칸이면 지속활동을 새로 만들거나 이미 있는 것을 잇는다 (체크는 지속활동 체크를 그대로 쓴다).
 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { habit: link, ...b } = parsed.data;
  if (b.kind === "number" && (b.target_value === null || b.target_value === undefined)) return fail("목표값을 입력하세요.");
  if (b.kind === "habit" && (!link || link.mode === "unlink")) return fail("지속활동을 고르거나 새로 만드세요.");
  if (!(await liveCategory(supabase, b.category_id))) return fail("쓰는 카테고리가 아니에요.", 404);

  const linked = b.kind === "habit" && link && link.mode !== "unlink" ? await applyHabitLink(supabase, user.id, link, b.title) : null;
  if (linked && "error" in linked) return linked.error;

  const row = {
    user_id: user.id,
    category_id: b.category_id,
    position: b.position,
    title: b.title,
    kind: b.kind,
    note: b.note || null,
    habit_id: linked?.habit.id ?? null,
    due_on: b.kind === "task" || b.kind === "number" ? (b.due_on ?? null) : null,
    unit: b.kind === "number" ? b.unit || null : null,
    start_value: b.kind === "number" ? (b.start_value ?? null) : null,
    target_value: b.kind === "number" ? (b.target_value ?? null) : null,
    measure: b.kind === "number" ? (b.measure ?? "latest") : null,
  };
  const { data, error } = await supabase.from("dream_cells").insert(row).select("*").single();
  if (error) {
    // 새로 만든 지속활동은 되돌린다
    if (linked?.created) await supabase.from("habits").delete().eq("id", linked.habit.id);
    return dbFail(error);
  }
  return json({ cell: normCell(data as DreamCellRow), habit: linked?.habit ?? null });
});
