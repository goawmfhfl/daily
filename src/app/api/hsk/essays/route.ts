import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { gradeEssay } from "@/lib/ai/hsk-writing";
import { gradeSpeech } from "@/lib/ai/hsk-speaking";
import { countChars, countHan } from "@/lib/hsk-writing";
import { hasOpenAI } from "@/lib/openai";
import type { HskEssayRow, HskSetRow } from "@/lib/types";

/** 채점은 보통 15~30초 */
export const maxDuration = 120;

const Body = z.object({
  set_id: z.string().uuid(),
  mode: z.enum(["first", "retry"]),
  body: z.string().max(4000),
  duration_sec: z.number().int().min(0).max(24 * 3600).optional(),
  used_hint: z.boolean().default(false),
  /** 말하기: 준비 메모 · 준비에 쓴 시간 · 음성을 다시 들은 횟수 */
  memo: z.string().max(2000).optional(),
  prep_sec: z.number().int().min(0).max(24 * 3600).optional(),
  replays: z.number().int().min(0).max(50).optional(),
});

/** POST /api/hsk/essays — 쓴 글 · 타이핑한 말하기 답을 AI 로 채점해 저장한다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { set_id, mode, duration_sec, used_hint, prep_sec, replays } = parsed.data;
  const body = parsed.data.body.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
  if (countHan(body) < 10) return fail("중국어로 10자 이상 써 주세요.");
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);

  const { data: set } = await supabase.from("hsk_sets").select("*").eq("id", set_id).maybeSingle<HskSetRow>();
  const speaking = set?.section === "speaking" && set.speaking ? set.speaking : null;
  const writing = set?.section === "writing" && set.writing ? set.writing : null;
  if (!set || (!speaking && !writing)) return fail("쓰기 · 말하기 문제를 찾을 수 없습니다.", 404);

  const graded = await (speaking ? gradeSpeech(speaking, body, { passage: set.passage }) : gradeEssay(writing!, body)).catch((e) => {
    console.error("[hsk-essay] 채점 실패", e);
    return null;
  });
  if (!graded) return fail(`채점하지 못했습니다. 잠시 뒤 다시 제출해 주세요. ${speaking ? "쓴 답" : "쓴 글"}은 그대로 있어요.`, 502);

  const memo = speaking ? parsed.data.memo?.trim() || null : null;
  const { data: essay, error } = await supabase
    .from("hsk_essays")
    .insert({
      user_id: user.id,
      set_id,
      mode,
      body,
      chars: countChars(body),
      duration_sec: duration_sec ?? null,
      used_hint,
      ...(speaking ? { memo, prep_sec: prep_sec ?? null, replays: replays ?? 0 } : {}),
      score: graded.score,
      grading: graded.grading,
      model: graded.model,
    })
    .select("*")
    .single<HskEssayRow>();
  if (error || !essay) return fail(error?.message ?? "저장하지 못했습니다.", 500);
  return json({ essay });
});
