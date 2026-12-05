import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { FactorEntityRow } from "@/lib/types";

const Patch = z.object({
  name: z.string().trim().min(1).max(24).optional(),
  hidden: z.boolean().optional(),
});

/** PATCH /api/factor-entities/[id] { name?, hidden? } — 요인 이름 바꾸기 · 숨기기 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");

  const { data: cur } = await supabase.from("factor_entities").select("*").eq("id", id).maybeSingle<FactorEntityRow>();
  if (!cur) return fail("요인을 찾을 수 없습니다.", 404);

  const patch: Partial<FactorEntityRow> = {};
  if (parsed.data.hidden !== undefined) patch.hidden = parsed.data.hidden;
  if (parsed.data.name && parsed.data.name !== cur.name) {
    const { data: same } = await supabase
      .from("factor_entities")
      .select("id")
      .eq("kind", cur.kind)
      .eq("name", parsed.data.name)
      .maybeSingle();
    if (same) return fail("같은 이름의 요인이 이미 있어요. ‘다른 요인과 합치기’를 써 주세요.", 409);
    patch.name = parsed.data.name;
    // 예전 이름은 다음 뽑기 때 같은 것으로 알아보도록 별칭에 남긴다
    patch.aliases = [...new Set([...cur.aliases, cur.name])];
  }
  if (Object.keys(patch).length === 0) return json({ entity: cur });

  const { data, error } = await supabase.from("factor_entities").update(patch).eq("id", id).select("*").single<FactorEntityRow>();
  if (error || !data) return fail(error?.message ?? "저장 실패", 500);
  return json({ entity: data });
});
