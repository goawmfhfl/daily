import { z } from "zod";
import { after } from "next/server";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { embed, hasOpenAI } from "@/lib/openai";
import { fetchEntry } from "@/lib/data";
import { saveEntrySummary } from "@/lib/ai/summary";
import type { EntryRow } from "@/lib/types";
import { refreshEntryFactors, touchFactorRun } from "@/lib/entry-factors-server";

// 본문을 고치면 핵심 요약을 다시 만들고, 감정 요인을 다시 뽑는다 (after)
export const maxDuration = 120;

const Patch = z.object({
  content: z.string().trim().min(1).max(20000).optional(),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  /** 떠오른 시각. null 이면 작성 시각으로 되돌린다 */
  occurred_at: z.string().datetime({ offset: true }).nullable().optional(),
});

export const GET = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const entry = await fetchEntry(supabase, id);
  if (!entry) return fail("기록을 찾을 수 없습니다.", 404);
  return json({ entry });
});

export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");

  // 수정 화면은 날짜만 고쳐도 본문을 함께 보내므로, 본문이 정말 바뀌었을 때만 요약·임베딩을 다시 만든다
  const before = parsed.data.content
    ? (await supabase.from("entries").select("content").eq("id", id).maybeSingle<{ content: string }>()).data
    : null;

  const { data, error } = await supabase
    .from("entries")
    .update(parsed.data)
    .eq("id", id)
    .select("*")
    .single<EntryRow>();
  if (error) return fail(error.message, 500);
  const contentChanged = !!parsed.data.content && before?.content !== parsed.data.content;

  // 본문이 바뀌면 감정 요인을 다시 뽑고, 날짜·시각만 바뀌면 지문만 맞춘다
  after(() =>
    parsed.data.content ? refreshEntryFactors(supabase, user.id, id) : touchFactorRun(supabase, id),
  );

  if (contentChanged) {
    const [summary] = await Promise.all([
      // 위기 표시 기록은 요약하지 않는다 (분석 제외)
      data.risk_flag || !hasOpenAI() ? Promise.resolve(null) : saveEntrySummary(supabase, data),
      embed(data.content).then(async (vector) => {
        if (vector) {
          await supabase
            .from("entry_embeddings")
            .upsert({ entry_id: id, user_id: user.id, embedding: vector });
        }
      }),
    ]);
    // 다시 만들지 못했으면 예전 본문의 요약을 남겨 두지 않는다 (상세 화면에서 "요약 만들기"로 다시)
    if (!summary && data.summary) await supabase.from("entries").update({ summary: null }).eq("id", id);
    return json({ entry: { ...data, summary } });
  }
  return json({ entry: data });
});

export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("entries").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});
