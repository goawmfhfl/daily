import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { Color, Emoji, Slot, dbFail } from "@/lib/dream-api";

const Body = z.object({
  board_id: z.string().uuid(),
  position: Slot,
  name: z.string().trim().min(1).max(20),
  emoji: Emoji.optional(),
  color: Color.optional(),
  vision: z.string().trim().max(120).nullable().optional(),
});

/** POST /api/dream/categories — 빈 자리에 카테고리 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("카테고리 이름을 입력하세요.");
  const { data: board } = await supabase
    .from("dream_boards")
    .select("id")
    .eq("id", parsed.data.board_id)
    .is("archived_at", null)
    .maybeSingle();
  if (!board) return fail("쓰는 판이 아니에요.", 404);
  const { data, error } = await supabase
    .from("dream_categories")
    .insert({ ...parsed.data, vision: parsed.data.vision || null, user_id: user.id })
    .select("*")
    .single();
  if (error) return dbFail(error);
  return json({ category: data });
});
