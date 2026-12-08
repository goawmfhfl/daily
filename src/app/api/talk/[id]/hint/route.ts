import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { talkHints } from "@/lib/ai/talk";
import type { TalkSessionRow } from "@/lib/types";

export const maxDuration = 60;

/** POST /api/talk/[id]/hint — 지금 할 수 있는 말 3개 (힌트 쓴 횟수 +1) */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);

  const { data: s } = await supabase.from("talk_sessions").select("*").eq("id", id).maybeSingle<TalkSessionRow>();
  if (!s) return fail("연습을 찾지 못했어요.", 404);
  if (s.status !== "active") return fail("이미 마친 대화예요.", 409);

  const hints = await talkHints(s.scenario, s.level, s.messages, s.goals_done);
  // 대화 저장의 updated_at 비교에 끼어들지 않도록 횟수만 올린다
  const hints_used = s.hints_used + 1;
  await supabase.from("talk_sessions").update({ hints_used }).eq("id", id);
  return json({ hints, hints_used });
});
