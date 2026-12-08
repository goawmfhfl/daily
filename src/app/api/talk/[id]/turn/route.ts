import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { talkReply } from "@/lib/ai/talk";
import { TALK_MAX_TURNS, TALK_TEXT_MAX } from "@/lib/talk";
import type { TalkSessionRow, TalkUserMessage } from "@/lib/types";

export const maxDuration = 60;

const Body = z.object({
  text: z.string().trim().min(1).max(TALK_TEXT_MAX),
  via: z.enum(["voice", "text"]),
  unclear: z.array(z.number().int().min(0)).max(TALK_TEXT_MAX).default([]),
});

/**
 * POST /api/talk/[id]/turn — 내 말을 보내고 상대 답을 받는다.
 * 내 말과 상대 답을 한 번에 붙여 저장한다 (답을 못 만들면 아무것도 저장하지 않음).
 * 그 사이 다른 화면에서 대화가 이어졌으면(updated_at 이 바뀜) 409.
 */
export const POST = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(`말은 1~${TALK_TEXT_MAX}자로 보내 주세요.`);
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);

  const { data: s } = await supabase.from("talk_sessions").select("*").eq("id", id).maybeSingle<TalkSessionRow>();
  if (!s) return fail("연습을 찾지 못했어요.", 404);
  if (s.status !== "active") return fail("이미 마친 대화예요.", 409);
  if (s.user_turns >= TALK_MAX_TURNS) return fail(`한 번의 연습에서는 ${TALK_MAX_TURNS}번까지 말할 수 있어요. 마치고 피드백을 받아 보세요.`, 409);

  const { text, via, unclear } = parsed.data;
  const length = [...text].length;
  const mine: TalkUserMessage = {
    role: "user",
    text,
    via,
    unclear: [...new Set(unclear)].filter((i) => i < length).sort((a, b) => a - b),
    fix: null,
    at: new Date().toISOString(),
  };
  const messages = [...s.messages, mine];
  const r = await talkReply(s.scenario, s.level, messages, s.goals_done);
  mine.fix = r.fix;

  const { data, error } = await supabase
    .from("talk_sessions")
    .update({
      messages: [...messages, r.reply],
      goals_done: r.goals_done,
      user_turns: s.user_turns + 1,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("updated_at", s.updated_at)
    .select("*")
    .maybeSingle<TalkSessionRow>();
  if (error) return fail(error.message, 500);
  if (!data) return fail("다른 화면에서 대화가 이어졌어요. 새로 고친 뒤 다시 말해 주세요.", 409);
  return json({ session: data, ended: r.ended });
});
