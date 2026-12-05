import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { FactorEntityRow } from "@/lib/types";

const Body = z.object({ into: z.string().uuid() });

/**
 * POST /api/factor-entities/[id]/merge { into } — 이 요인을 다른 요인으로 합친다.
 * 기록별 요인을 합친 곳으로 옮기고(같은 기록·감정이 겹치면 하나만), 이 요인은 merged_into 로 남겨
 * 다음 뽑기 때 같은 이름이 나와도 합친 곳으로 간다.
 */
export const POST = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const into = parsed.data.into;
  if (into === id) return fail("같은 요인끼리는 합칠 수 없어요.");

  const { data: rows } = await supabase.from("factor_entities").select("*").in("id", [id, into]);
  const source = (rows as FactorEntityRow[] | null)?.find((r) => r.id === id);
  const target = (rows as FactorEntityRow[] | null)?.find((r) => r.id === into);
  if (!source || !target) return fail("요인을 찾을 수 없습니다.", 404);
  if (target.merged_into) return fail("이미 다른 요인에 합쳐진 요인으로는 합칠 수 없어요.");

  // 겹치는 (기록, 감정)은 이 요인 쪽을 지우고 나머지는 옮긴다
  const [{ data: srcRows }, { data: dstRows }] = await Promise.all([
    supabase.from("entry_factors").select("id, entry_id, emotion").eq("entity_id", id),
    supabase.from("entry_factors").select("entry_id, emotion").eq("entity_id", into),
  ]);
  const taken = new Set((dstRows ?? []).map((r) => `${r.entry_id}:${r.emotion}`));
  const dup = (srcRows ?? []).filter((r) => taken.has(`${r.entry_id}:${r.emotion}`)).map((r) => r.id as string);
  if (dup.length) {
    const del = await supabase.from("entry_factors").delete().in("id", dup);
    if (del.error) return fail(del.error.message, 500);
  }
  const move = await supabase.from("entry_factors").update({ entity_id: into }).eq("entity_id", id);
  if (move.error) return fail(move.error.message, 500);

  // 이 요인에 먼저 합쳐져 있던 것들도 합친 곳을 가리키게
  await supabase.from("factor_entities").update({ merged_into: into }).eq("merged_into", id);
  const src = await supabase.from("factor_entities").update({ merged_into: into, hidden: false }).eq("id", id);
  if (src.error) return fail(src.error.message, 500);
  const aliases = [...new Set([...target.aliases, source.name, ...source.aliases])].filter((a) => a !== target.name);
  await supabase.from("factor_entities").update({ aliases }).eq("id", into);

  return json({ ok: true, into });
});
