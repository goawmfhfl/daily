import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";
import { busyHabits, freeSlot, liveCategory, normCell } from "@/lib/dream-server";
import type { DreamCellRow } from "@/lib/types";

/**
 * POST /api/dream/cells/[id]/restore — 보관한 칸을 되살린다 (카테고리가 살아 있어야 함).
 * 원래 자리가 비었으면 그 자리로, 아니면 빈 자리로. 지속활동이 그새 다른 칸에 이어졌으면 연결은 풀고 되살린다.
 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: cell } = await supabase.from("dream_cells").select("*").eq("id", id).maybeSingle<DreamCellRow>();
  if (!cell) return fail("칸을 찾지 못했어요.", 404);
  if (!cell.archived_at) return fail("보관한 칸이 아니에요.");
  if (!(await liveCategory(supabase, cell.category_id))) return fail("카테고리가 보관되어 있어요. 카테고리를 먼저 되살려 주세요.", 409);

  const { data: live, error: liveErr } = await supabase
    .from("dream_cells")
    .select("position")
    .eq("category_id", cell.category_id)
    .is("archived_at", null);
  if (liveErr) return dbFail(liveErr);
  const position = freeSlot((live ?? []).map((r) => r.position as number), cell.position);
  if (position === null) return fail("이 카테고리에 빈 칸이 없어요. 칸 하나를 보관한 뒤 되살려 주세요.", 409);

  const unlink = !!cell.habit_id && (await busyHabits(supabase, [cell.habit_id])).has(cell.habit_id);
  const { data, error } = await supabase
    .from("dream_cells")
    .update({ archived_at: null, position, ...(unlink ? { habit_id: null } : {}) })
    .eq("id", id)
    .select("*")
    .single<DreamCellRow>();
  if (error) return dbFail(error);
  return json({ cell: normCell(data), unlinked: unlink });
});
