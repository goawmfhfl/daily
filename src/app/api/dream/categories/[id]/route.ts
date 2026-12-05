import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { Color, Emoji, dbFail } from "@/lib/dream-api";

const Patch = z.object({
  name: z.string().trim().min(1).max(20).optional(),
  emoji: Emoji.optional(),
  color: Color.optional(),
  vision: z.string().trim().max(120).nullable().optional(),
});

/** PATCH /api/dream/categories/[id] — 이름·이모지·색·되고 싶은 모습 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const patch = { ...parsed.data };
  if (patch.vision === "") patch.vision = null;
  const { data, error } = await supabase
    .from("dream_categories")
    .update(patch)
    .eq("id", id)
    .is("archived_at", null)
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ category: data });
});

/**
 * DELETE /api/dream/categories/[id] — 보관. 그 안의 칸도 같은 시각으로 보관한다. (?permanent=1 은 삭제)
 * 지우지 않으므로 지난 주·달 진척과 돌아보기 점수는 그대로 남는다. 이어진 지속활동은 그대로 둔다.
 */
export const DELETE = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  // ?permanent=1: 보관이 아니라 삭제. 칸·값·메모까지 함께 지워진다 (외래 키 cascade). 이어진 지속활동은 남는다
  if (new URL(req.url).searchParams.get("permanent") === "1") {
    const { data, error } = await supabase.from("dream_categories").delete().eq("id", id).select("id").maybeSingle();
    if (error) return dbFail(error);
    if (!data) return fail("카테고리를 찾지 못했어요.", 404);
    return json({ ok: true, deleted: true });
  }
  const now = new Date().toISOString();
  const cells = await supabase.from("dream_cells").update({ archived_at: now }).eq("category_id", id).is("archived_at", null);
  if (cells.error) return dbFail(cells.error);
  const { error } = await supabase.from("dream_categories").update({ archived_at: now }).eq("id", id).is("archived_at", null);
  if (error) return dbFail(error);
  return json({ ok: true, archived_at: now });
});
