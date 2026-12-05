import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail } from "@/lib/dream-api";

const Body = z.object({
  kind: z.enum(["category", "cell"]),
  ids: z.array(z.string().uuid()).min(1).max(8),
  positions: z.array(z.number().int().min(0).max(7)).min(1).max(8),
});

/**
 * PUT /api/dream/order — 카테고리·칸 자리 맞바꾸기 (끌어 놓기).
 * 옮기는 행들의 새 자리를 한 번에 보낸다. 겹치지 않게 DB 함수(dream_move)가 한 트랜잭션으로 바꾼다.
 */
export const PUT = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success || parsed.data.ids.length !== parsed.data.positions.length) return fail("입력이 올바르지 않습니다.");
  if (new Set(parsed.data.positions).size !== parsed.data.positions.length) return fail("자리가 겹쳐요.");
  const { error } = await supabase.rpc("dream_move", {
    p_kind: parsed.data.kind,
    p_ids: parsed.data.ids,
    p_positions: parsed.data.positions,
  });
  if (error) return dbFail(error);
  return json({ ok: true });
});
