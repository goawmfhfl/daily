import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

const Patch = z.object({
  dream: z.string().trim().max(200).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
});

/** PATCH /api/dream/boards/[id] — 가운데 꿈 문장·메모 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { data, error } = await supabase
    .from("dream_boards")
    .update({ ...parsed.data, ...(parsed.data.note === "" ? { note: null } : {}) })
    .eq("id", id)
    .is("archived_at", null)
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ board: data });
});

/**
 * DELETE /api/dream/boards/[id] — 보관한 판 삭제 (되돌릴 수 없음).
 * 그 판의 카테고리·칸·값·메모·감정 연결·돌아보기가 함께 지워진다 (외래 키 cascade). 이어진 지속활동은 남는다.
 * 지금 쓰는 판은 지우지 않는다: 먼저 새 판을 시작해 보관한 뒤에 지운다.
 */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("dream_boards")
    .delete()
    .eq("id", id)
    .not("archived_at", "is", null)
    .select("id")
    .maybeSingle();
  if (error) return dbFail(error);
  if (!data) return fail("보관한 판을 찾지 못했어요. 지금 쓰는 판은 삭제할 수 없어요.", 404);
  return json({ ok: true, deleted: true });
});
