import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

const Body = z.object({
  kind: z.enum(["category", "cell"]),
  ids: z.array(z.string().uuid()).min(1).max(8),
  positions: z.array(z.number().int().min(0).max(7)).min(1).max(8),
  /** 칸만: 옮겨 갈 카테고리 (주면 다른 카테고리로도 옮긴다). 없으면 지금 카테고리 안에서 자리만 바꾼다 */
  categories: z.array(z.string().uuid()).min(1).max(8).optional(),
});

/**
 * PUT /api/dream/order — 카테고리·칸 자리 맞바꾸기 (끌어 놓기).
 * 옮기는 행들의 새 자리를 한 번에 보낸다. 겹치지 않게 DB 함수(dream_move / dream_move_cells)가 한 트랜잭션으로 바꾼다.
 * 칸에 categories 를 주면 같은 판의 다른 카테고리로 옮기거나, 다른 카테고리의 칸과 맞바꾼다.
 */
export const PUT = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success || parsed.data.ids.length !== parsed.data.positions.length) return fail("입력이 올바르지 않습니다.");
  const { kind, ids, positions, categories } = parsed.data;

  if (kind === "cell" && categories) {
    if (categories.length !== ids.length) return fail("입력이 올바르지 않습니다.");
    const slots = categories.map((c, i) => `${c}:${positions[i]}`);
    if (new Set(slots).size !== slots.length) return fail("자리가 겹쳐요.");

    // 옮길 칸과 오갈 카테고리가 모두 살아 있고 한 판에 있는지
    const { data: cells, error: cellErr } = await supabase.from("dream_cells").select("id, category_id, archived_at").in("id", ids);
    if (cellErr) return dbFail(cellErr);
    if ((cells ?? []).length !== ids.length || cells!.some((c) => c.archived_at)) return fail("칸을 찾지 못했어요.", 404);
    const catIds = [...new Set([...categories, ...cells!.map((c) => c.category_id as string)])];
    const { data: cats, error: catErr } = await supabase.from("dream_categories").select("id, board_id, archived_at").in("id", catIds);
    if (catErr) return dbFail(catErr);
    if ((cats ?? []).length !== catIds.length || cats!.some((c) => c.archived_at)) return fail("카테고리를 찾지 못했어요.", 404);
    if (new Set(cats!.map((c) => c.board_id)).size !== 1) return fail("같은 판 안에서만 옮길 수 있어요.");

    const { error } = await supabase.rpc("dream_move_cells", { p_ids: ids, p_categories: categories, p_positions: positions });
    if (error) return error.code === "23505" ? fail("그 자리에 이미 칸이 있어요. 새로고침 후 다시 해 주세요.", 409) : dbFail(error);
    return json({ ok: true });
  }

  if (new Set(positions).size !== positions.length) return fail("자리가 겹쳐요.");
  const { error } = await supabase.rpc("dream_move", { p_kind: kind, p_ids: ids, p_positions: positions });
  if (error) return dbFail(error);
  return json({ ok: true });
});
