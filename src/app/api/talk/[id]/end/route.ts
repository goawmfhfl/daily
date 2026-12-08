import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { talkFeedback } from "@/lib/ai/talk";
import { TALK_MIN_TURNS_FOR_FEEDBACK } from "@/lib/talk";
import type { TalkFeedback, TalkSessionRow } from "@/lib/types";

export const maxDuration = 120;

/**
 * POST /api/talk/[id]/end — 대화를 마치고 피드백을 만든다.
 * 먼저 마친 것으로 저장하고 피드백을 만든다: 피드백이 실패해도 다시 부르면 다시 만든다.
 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();

  const { data: s } = await supabase.from("talk_sessions").select("*").eq("id", id).maybeSingle<TalkSessionRow>();
  if (!s) return fail("연습을 찾지 못했어요.", 404);
  if (s.feedback) return json({ session: s });
  if (s.user_turns < TALK_MIN_TURNS_FOR_FEEDBACK) {
    return fail(`피드백을 받으려면 적어도 ${TALK_MIN_TURNS_FOR_FEEDBACK}번은 말해 주세요.`);
  }
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);

  const now = new Date().toISOString();
  let session = s;
  if (s.status !== "ended") {
    const { data, error } = await supabase
      .from("talk_sessions")
      .update({ status: "ended", ended_at: now, updated_at: now })
      .eq("id", id)
      .select("*")
      .single<TalkSessionRow>();
    if (error || !data) return fail(error?.message ?? "마치지 못했어요.", 500);
    session = data;
  }

  // 지난 연습의 "다음에 집중할 것" (이번에 어떻게 했는지 짚어 준다)
  const { data: prev } = await supabase
    .from("talk_sessions")
    .select("feedback")
    .eq("status", "ended")
    .not("feedback", "is", null)
    .neq("id", id)
    .order("ended_at", { ascending: false })
    .limit(1)
    .maybeSingle<{ feedback: TalkFeedback }>();

  let feedback: TalkFeedback;
  try {
    feedback = await talkFeedback(session, prev?.feedback?.next_focus || null);
  } catch (e) {
    console.error("[talk] feedback failed", e);
    return fail("피드백을 만들지 못했어요. 다시 시도해 주세요.", 502, { session });
  }

  const { data, error } = await supabase
    .from("talk_sessions")
    .update({ feedback, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single<TalkSessionRow>();
  if (error || !data) return fail(error?.message ?? "피드백을 저장하지 못했어요.", 500);
  return json({ session: data });
});
