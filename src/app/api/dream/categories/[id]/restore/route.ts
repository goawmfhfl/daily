import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";
import { busyHabits, freeSlot, normCell } from "@/lib/dream-server";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";

/**
 * POST /api/dream/categories/[id]/restore — 보관한 카테고리를 지금 판에 되살린다.
 * 원래 자리가 비었으면 그 자리로, 아니면 빈 자리로. 카테고리와 함께 보관했던 칸도 같이 되살린다
 * (그 전에 따로 보관한 칸은 보관함에 남는다).
 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: cat } = await supabase
    .from("dream_categories")
    .select("*, dream_boards!inner(archived_at)")
    .eq("id", id)
    .maybeSingle<DreamCategoryRow & { dream_boards: { archived_at: string | null } }>();
  if (!cat) return fail("카테고리를 찾지 못했어요.", 404);
  if (!cat.archived_at) return fail("보관한 카테고리가 아니에요.");
  if (cat.dream_boards.archived_at) return fail("보관한 판의 카테고리는 되살릴 수 없어요. 지금 판에 새로 만들어 주세요.", 409);

  const { data: live, error: liveErr } = await supabase
    .from("dream_categories")
    .select("position")
    .eq("board_id", cat.board_id)
    .is("archived_at", null);
  if (liveErr) return dbFail(liveErr);
  const position = freeSlot((live ?? []).map((r) => r.position as number), cat.position);
  if (position === null) return fail("빈 자리가 없어요. 카테고리 하나를 보관한 뒤 되살려 주세요.", 409);

  const { data: together, error: cellErr } = await supabase
    .from("dream_cells")
    .select("id, habit_id")
    .eq("category_id", id)
    .eq("archived_at", cat.archived_at);
  if (cellErr) return dbFail(cellErr);
  const rows = (together ?? []) as Pick<DreamCellRow, "id" | "habit_id">[];
  const busy = await busyHabits(
    supabase,
    rows.flatMap((c) => (c.habit_id ? [c.habit_id] : [])),
  );
  const unlink = rows.filter((c) => c.habit_id && busy.has(c.habit_id)).map((c) => c.id);
  const keep = rows.filter((c) => !unlink.includes(c.id)).map((c) => c.id);

  const { data: category, error } = await supabase
    .from("dream_categories")
    .update({ archived_at: null, position })
    .eq("id", id)
    .select("*")
    .single();
  if (error) return dbFail(error);
  if (keep.length) {
    const r = await supabase.from("dream_cells").update({ archived_at: null }).in("id", keep);
    if (r.error) return dbFail(r.error);
  }
  if (unlink.length) {
    const r = await supabase.from("dream_cells").update({ archived_at: null, habit_id: null }).in("id", unlink);
    if (r.error) return dbFail(r.error);
  }
  const ids = rows.map((c) => c.id);
  const { data: cells } = ids.length ? await supabase.from("dream_cells").select("*").in("id", ids) : { data: [] };
  return json({ category, cells: ((cells ?? []) as DreamCellRow[]).map(normCell), unlinked: unlink.length });
});
