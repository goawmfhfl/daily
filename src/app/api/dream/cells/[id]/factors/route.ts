import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

const Body = z.object({ entity_ids: z.array(z.string().uuid()).max(12) });

/** PUT /api/dream/cells/[id]/factors — 이 칸과 이을 감정 요인 (통째로 바꾼다) */
export const PUT = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { data: cell } = await supabase.from("dream_cells").select("id").eq("id", id).maybeSingle();
  if (!cell) return fail("칸을 찾지 못했어요.", 404);
  const del = await supabase.from("dream_cell_factors").delete().eq("cell_id", id);
  if (del.error) return dbFail(del.error);
  const ids = [...new Set(parsed.data.entity_ids)];
  if (ids.length) {
    const { error } = await supabase
      .from("dream_cell_factors")
      .insert(ids.map((entity_id) => ({ cell_id: id, entity_id, user_id: user.id })));
    if (error) return dbFail(error);
  }
  const { data } = await supabase.from("dream_cell_factors").select("*").eq("cell_id", id);
  return json({ links: data ?? [] });
});
