import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { startCustom, startPreset, type TalkStart } from "@/lib/ai/talk";
import { TALK_LEVELS, TALK_THEME_MAX } from "@/lib/talk";
import { findPreset } from "@/lib/talk-scenarios";
import type { TalkSessionRow, TalkSessionSummary, TalkSource, TalkWord } from "@/lib/types";

export const maxDuration = 60;

/** 목록은 대화·표현을 빼고 받는다 */
const TALK_LIST_COLUMNS =
  "id,user_id,level,source,preset_id,scenario,goals_done,user_turns,hints_used,status,feedback,model,created_at,updated_at,ended_at";

/** GET /api/talk — 연습 목록 (최근 순) */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("talk_sessions")
    .select(TALK_LIST_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return fail(error.message, 500);
  return json({ sessions: (data ?? []) as unknown as TalkSessionSummary[] });
});

const Body = z.object({
  level: z.enum(TALK_LEVELS),
  /** 준비된 상황 */
  preset_id: z.string().max(40).optional(),
  /** 직접 받는 상황: 원하는 장면 (없으면 AI가 고름) */
  theme: z.string().max(TALK_THEME_MAX).nullable().optional(),
  /** 단어장에서 외우는 단어 넣기 */
  vocab: z.boolean().optional(),
  /** 같은 상황 다시 하기 (그 연습의 브리핑·첫 말을 그대로) */
  from: z.string().uuid().optional(),
});

/** 단어장에서 외우는 중인 단어·숙어 3개 (최근 60개 중에서 섞어서). 많으면 한 장면에 억지로 엮게 된다 */
async function pickWords(supabase: SupabaseClient): Promise<TalkWord[]> {
  const { data, error } = await supabase
    .from("zh_vocab")
    .select("hanzi,pinyin,meaning")
    .neq("kind", "sentence")
    .lt("stage", 7)
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw error;
  const pool = (data ?? []) as TalkWord[];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3).map((w) => ({
    hanzi: w.hanzi,
    pinyin: w.pinyin,
    // 단어장 뜻은 "1) … 2) …" 일 수 있어 첫 뜻만
    meaning: w.meaning.split(/\n|2\)/)[0].replace(/^1\)\s*/, "").trim(),
  }));
}

/** POST /api/talk — 새 연습 시작 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { level, preset_id, theme, vocab, from } = parsed.data;

  // 다시 하기: AI 없이 그대로 복사
  if (from) {
    const { data: prev } = await supabase.from("talk_sessions").select("*").eq("id", from).maybeSingle<TalkSessionRow>();
    if (!prev) return fail("연습을 찾지 못했어요.", 404);
    const opening = prev.messages.find((m) => m.role === "ai");
    if (!opening) return fail("이 연습은 다시 할 수 없어요.", 400);
    const { data, error } = await supabase
      .from("talk_sessions")
      .insert({
        user_id: user.id,
        level: prev.level,
        source: prev.source,
        preset_id: prev.preset_id,
        scenario: prev.scenario,
        expressions: prev.expressions,
        messages: [{ ...opening, at: new Date().toISOString() }],
        model: prev.model,
      })
      .select("*")
      .single<TalkSessionRow>();
    if (error || !data) return fail(error?.message ?? "시작하지 못했어요.", 500);
    return json({ session: data });
  }

  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않아 회화 연습을 할 수 없어요.", 503);

  let start: TalkStart;
  let source: TalkSource;
  if (preset_id) {
    const p = findPreset(preset_id);
    if (!p) return fail("상황을 찾지 못했어요.", 404);
    source = "preset";
    start = await startPreset(
      {
        title: p.title,
        setting: p.setting,
        ai_role: p.ai_role,
        user_role: p.user_role,
        ai_gender: p.ai_gender,
        goals: p.goals,
        target_words: [],
      },
      level,
    );
  } else {
    const words = vocab ? await pickWords(supabase) : [];
    if (vocab && !words.length) return fail("단어장에 외우는 중인 단어가 없어요. 단어를 먼저 모아 주세요.");
    const { data: recent } = await supabase
      .from("talk_sessions")
      .select("scenario")
      .neq("source", "preset")
      .order("created_at", { ascending: false })
      .limit(6);
    const avoid = ((recent ?? []) as { scenario: { title: string } }[]).map((r) => r.scenario.title);
    source = vocab ? "vocab" : "custom";
    start = await startCustom(level, theme?.trim() || null, words, avoid);
  }

  const { data, error } = await supabase
    .from("talk_sessions")
    .insert({
      user_id: user.id,
      level,
      source,
      preset_id: preset_id ?? null,
      scenario: start.scenario,
      expressions: start.expressions,
      messages: [start.opening],
      model: start.model,
    })
    .select("*")
    .single<TalkSessionRow>();
  if (error || !data) return fail(error?.message ?? "시작하지 못했어요.", 500);
  return json({ session: data });
});
