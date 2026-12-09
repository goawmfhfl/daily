import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { buildHskStudy } from "@/lib/ai/hsk-study";
import type { HskSetRow, HskStudyRow } from "@/lib/types";

export const maxDuration = 90;

/**
 * POST /api/hsk/sets/[id]/study — 지문을 문장별로 (병음 · 단어 뜻 · 해석).
 * 만들어 둔 게 있으면 그대로, 없으면 한 번 만들어 저장한다.
 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const { data: cached } = await supabase.from("hsk_studies").select("*").eq("set_id", id).maybeSingle<HskStudyRow>();
  if (cached) return json({ study: cached });

  const { data: set } = await supabase.from("hsk_sets").select("*").eq("id", id).maybeSingle<HskSetRow>();
  if (!set) return fail("세트를 찾지 못했어요.", 404);
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);

  const built = await buildHskStudy(set).catch((e) => {
    console.error(e);
    return null;
  });
  if (!built) return fail("문장 풀이를 만들지 못했어요. 잠시 뒤 다시 눌러 주세요.", 502);

  const row = { set_id: id, user_id: user.id, sentences: built.sentences, model: built.model };
  const { data, error } = await supabase
    .from("hsk_studies")
    .upsert(row, { onConflict: "set_id" })
    .select("*")
    .single<HskStudyRow>();
  // 저장에 실패해도 이번에는 보여 준다 (다음에 다시 만든다)
  return json({ study: error || !data ? { ...row, created_at: new Date().toISOString() } : data });
});
