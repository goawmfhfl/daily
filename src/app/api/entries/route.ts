import { z } from "zod";
import { after } from "next/server";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { detectCrisis } from "@/lib/crisis";
import { getSettings, fetchHabits, fetchEntries, fetchEntry } from "@/lib/data";
import { suggestTagsAndReply } from "@/lib/ai/tagging";
import { summarizeEntry } from "@/lib/ai/summary";
import { embed, hasOpenAI } from "@/lib/openai";
import { refreshEntryFactors } from "@/lib/entry-factors-server";
import type { EntryRow, EntrySummary, TagSuggestion } from "@/lib/types";

const Body = z.object({
  content: z.string().trim().min(1).max(20000),
  mode: z.enum(["free", "dialogue"]),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

// 저장 뒤 감정 요인 뽑기(after)까지 이 시간 안에서 돈다
export const maxDuration = 120;

/** 클라이언트 캐시가 한 번 받아 모든 화면에서 나눠 쓰는 전체 기록 목록 */
const ENTRIES_LIMIT = 2000;

/** GET /api/entries — 내 기록 전체(태그 포함), 최신순 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const entries = await fetchEntries(supabase, { limit: ENTRIES_LIMIT });
  return json({ entries });
});

/**
 * POST /api/entries
 * 1) 위기 표현 1차 감지 → 감지되면 태깅/응답 없이 저장만 하고 crisis=true 반환
 * 2) 저장 → AI 태그 제안 + 한 줄 응답, 핵심 요약(함께) → 임베딩
 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const body = parsed.data;

  const settings = await getSettings(supabase, user.id);
  const ruleCrisis = detectCrisis(body.content);

  const { data: entry, error } = await supabase
    .from("entries")
    .insert({
      user_id: user.id,
      content: body.content,
      mode: body.mode,
      entry_date: body.entry_date,
      // AI 응답은 이제 공감 한 가지뿐 (예전 모드 값은 기존 기록에만 남아 있다)
      ai_mode: "comfort",
      risk_flag: ruleCrisis,
    })
    .select("*")
    .single<EntryRow>();
  if (error || !entry) return fail(error?.message ?? "저장 실패", 500);

  if (ruleCrisis) {
    return json({ entry: { ...entry, entry_tags: [] }, crisis: true, suggestion: null });
  }

  let suggestion: TagSuggestion | null = null;
  let summary: EntrySummary | null = null;
  let aiError: string | null = null;

  if (hasOpenAI()) {
    // 태그 제안과 핵심 요약을 함께 부른다 (기다리는 시간은 늘지 않는다). 요약이 실패해도 저장은 그대로
    const [tagged, summarized] = await Promise.allSettled([
      fetchHabits(supabase, true).then((habits) =>
        suggestTagsAndReply({
          content: body.content,
          entryDate: body.entry_date,
          mode: body.mode,
          settings,
          habitNames: habits.map((h) => h.name),
        }),
      ),
      summarizeEntry({ content: body.content, mode: body.mode }),
    ]);
    if (tagged.status === "fulfilled") suggestion = tagged.value;
    else {
      console.error("[tagging]", tagged.reason);
      aiError = tagged.reason instanceof Error ? tagged.reason.message : "AI 응답 실패";
    }
    if (summarized.status === "fulfilled") summary = summarized.value;
    else console.error("[summary]", summarized.reason);
  } else {
    aiError = "OPENAI_API_KEY 가 설정되지 않아 태그 제안을 건너뜁니다.";
  }

  // 위기 표시가 된 기록은 요약도 남기지 않는다 (분석 제외)
  if (suggestion?.risk) {
    await supabase.from("entries").update({ risk_flag: true }).eq("id", entry.id);
    return json({
      entry: { ...entry, risk_flag: true, entry_tags: [] },
      crisis: true,
      suggestion: null,
    });
  }

  if (suggestion || summary) {
    await supabase
      .from("entries")
      .update({ ...(suggestion ? { ai_reply: suggestion.reply } : {}), ...(summary ? { summary } : {}) })
      .eq("id", entry.id);
  }

  if (suggestion) {
    // AI 추출 태그는 즉시 저장(source=ai). 사용자가 확인하면 PUT /tags 로 덮어쓴다.
    const aiTags = [
      ...suggestion.emotions.map((v) => ({ kind: "emotion", value: v })),
      { kind: "intensity", value: String(suggestion.intensity) },
      ...suggestion.events.map((v) => ({ kind: "event", value: v })),
      ...(suggestion.stressor ? [{ kind: "stressor", value: suggestion.stressor }] : []),
      { kind: "energy", value: String(suggestion.energy) },
      { kind: "stress_level", value: String(suggestion.stress_level) },
      ...suggestion.self_view_positive.map((v) => ({ kind: "self_view_positive", value: v })),
      ...suggestion.self_view_negative.map((v) => ({ kind: "self_view_negative", value: v })),
    ].map((t) => ({ ...t, entry_id: entry.id, user_id: user.id, source: "ai" }));
    if (aiTags.length) await supabase.from("entry_tags").insert(aiTags);
    // 응답을 보낸 뒤 감정별 요인을 뽑아 둔다 (타임라인 인사이트)
    after(() => refreshEntryFactors(supabase, user.id, entry.id));
  }

  // 의미 검색용 임베딩 (실패해도 저장은 유지)
  const vector = await embed(body.content);
  if (vector) {
    await supabase
      .from("entry_embeddings")
      .upsert({ entry_id: entry.id, user_id: user.id, embedding: vector });
  }

  // 클라이언트 캐시에 바로 넣을 수 있도록 태그까지 포함해 돌려준다
  const saved = await fetchEntry(supabase, entry.id);
  return json({
    entry: saved ?? { ...entry, ai_reply: suggestion?.reply ?? null, summary, entry_tags: [] },
    crisis: false,
    suggestion,
    ai_error: aiError,
  });
});
