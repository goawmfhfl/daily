import { z } from "zod";
import { handler, requireUser, fail } from "@/lib/api-server";
import { hasOpenAI, openai } from "@/lib/openai";
import { talkVoice } from "@/lib/talk";

export const maxDuration = 60;

const MODEL = () => process.env.OPENAI_MODEL_TTS || "gpt-4o-mini-tts";

const Body = z.object({
  text: z.string().trim().min(1).max(400),
  gender: z.enum(["female", "male"]).default("female"),
});

/** POST /api/talk/speech { text, gender } — 중국어 문장을 소리(mp3)로. 브라우저가 문장별로 기억해 다시 쓴다 */
export const POST = handler(async (req) => {
  await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("문장이 올바르지 않아요.");

  const model = MODEL();
  const audio = await openai().audio.speech.create({
    model,
    voice: talkVoice(parsed.data.gender),
    input: parsed.data.text,
    response_format: "mp3",
    ...(model.startsWith("gpt-")
      ? { instructions: "用标准普通话说，发音清晰、自然，像真实生活中的对话。语速适中，适合中文学习者跟读。" }
      : {}),
  });
  const buf = await audio.arrayBuffer();
  return new Response(buf, {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=604800" },
  });
});
