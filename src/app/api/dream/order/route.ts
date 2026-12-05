import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { dbFail, Slot } from "@/lib/dream-api";
import type { DreamCategoryRow, DreamCellRow } from "@/lib/types";

const Id = z.string().uuid();

/** 무엇을 어디로만 보낸다. 그 자리에 지금 누가 있는지는 DB가 정한다 */
const Body = z.union([
  /** 칸: category_id 의 position 으로. category_id 가 없으면 지금 카테고리 안에서, position 이 없으면 첫 빈 자리로 */
  z.object({ kind: z.literal("cell"), id: Id, category_id: Id.optional(), position: Slot.optional() }),
  z.object({ kind: z.literal("category"), id: Id, position: Slot }),
  /** 예전 화면(배포 전에 열어 둔 탭)이 보내던 모양. 첫 줄이 끌어 온 것이라 그것만 쓰고 짝은 DB가 다시 찾는다 */
  z.object({
    kind: z.enum(["category", "cell"]),
    ids: z.array(Id).min(1).max(8),
    positions: z.array(Slot).min(1).max(8),
    categories: z.array(Id).min(1).max(8).optional(),
  }),
]);

const REASON: Record<string, [string, number]> = {
  "dream:category_full": ["그 카테고리에 빈 자리가 없어요. 칸 위에 바로 놓으면 그 칸과 자리를 맞바꿔요.", 409],
  "dream:cell_not_found": ["칸을 찾지 못했어요.", 404],
  "dream:category_not_found": ["카테고리를 찾지 못했어요.", 404],
  "dream:board_archived": ["보관한 판은 고칠 수 없어요.", 409],
  "dream:bad_position": ["자리가 올바르지 않습니다.", 400],
};

/**
 * PUT /api/dream/order — 칸·카테고리 옮기기 (끌어 놓기).
 * DB 함수(dream_place_cell / dream_place_category)가 판을 잠근 채 지금 그 자리의 주인을 찾아 맞바꾸고,
 * 바뀐 행을 돌려준다. 화면이 DB와 조금 어긋나 있어도 옮기기는 실패하지 않고, 돌려받은 행으로 화면을 맞춘다.
 */
export const PUT = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const b = parsed.data;
  const { kind, id, position, category_id } =
    "ids" in b ? { kind: b.kind, id: b.ids[0], position: b.positions[0], category_id: b.categories?.[0] } : { category_id: undefined, ...b };

  if (kind === "cell") {
    const { data, error } = await supabase.rpc("dream_place_cell", {
      p_cell: id,
      p_category: category_id ?? null,
      p_position: position ?? null,
    });
    if (error) return placeFail(error);
    return json({ cells: (data ?? []) as DreamCellRow[] });
  }
  if (position === undefined) return fail("입력이 올바르지 않습니다.");
  const { data, error } = await supabase.rpc("dream_place_category", { p_category: id, p_position: position });
  if (error) return placeFail(error);
  return json({ categories: (data ?? []) as DreamCategoryRow[] });
});

function placeFail(error: { code?: string; message: string }) {
  const known = REASON[error.message];
  return known ? fail(known[0], known[1]) : dbFail(error);
}
