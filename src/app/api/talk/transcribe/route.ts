import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI, openai } from "@/lib/openai";
import { unclearChars, type TokenLogprob } from "@/lib/talk-transcribe";

export const maxDuration = 60;

const MAX_BYTES = 10 * 1024 * 1024;
const MODEL = () => process.env.OPENAI_MODEL_TRANSCRIBE || "gpt-4o-mini-transcribe";

/** 브라우저마다 녹음 형식이 다르다 (Chrome webm, Safari mp4). 확장자로 형식을 알리므로 이름을 맞춘다 */
function extFor(type: string) {
  if (type.includes("mp4") || type.includes("m4a") || type.includes("aac")) return "mp4";
  if (type.includes("ogg")) return "ogg";
  if (type.includes("wav")) return "wav";
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3";
  return "webm";
}

const FULL_WIDTH: Record<string, string> = { ",": "，", "?": "？", "!": "！", ".": "。", ":": "：", ";": "；" };

/** 받아쓰기가 영문 문장부호를 쓰면 중국어 문장부호로 (숫자 사이 소수점·쉼표는 그대로) */
function zhPunct(t: string) {
  return t
    .replace(/(?<!\d)[,?!.:;](?!\d)/g, (m) => FULL_WIDTH[m])
    .replace(/\s*([，。？！：；])\s*/g, "$1")
    .trim();
}

/**
 * POST /api/talk/transcribe (multipart: audio, context?) — 녹음을 글자로.
 * context 는 상대의 직전 말: 받아쓰기가 대화 흐름을 알면 더 정확하다.
 * 확신이 낮았던 글자 위치(unclear)도 함께 돌려준다 (발음을 다시 볼 곳).
 */
export const POST = handler(async (req) => {
  await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);

  const form = await req.formData().catch(() => null);
  const audio = form?.get("audio");
  if (!(audio instanceof Blob) || audio.size < 800) return fail("녹음이 너무 짧아요. 조금 더 길게 말해 주세요.");
  if (audio.size > MAX_BYTES) return fail("녹음이 너무 길어요. 한 번에 1분 안으로 말해 주세요.");
  const context = String(form?.get("context") ?? "").slice(0, 300);

  const type = audio.type || "audio/webm";
  const file = new File([audio], `speech.${extFor(type)}`, { type });
  const model = MODEL();
  const res = await openai().audio.transcriptions.create({
    file,
    model,
    language: "zh",
    response_format: "json",
    prompt: [
      "这是一位韩国人在练习中文口语。请用简体中文逐字转写他实际说的话，不要改正语法或用词错误，不要补充没说的内容。",
      context ? `对方刚才说：${context}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    ...(model.startsWith("gpt-4o") ? { include: ["logprobs" as const] } : {}),
  });

  const text = zhPunct(res.text);
  if (!text) return fail("잘 들리지 않았어요. 조금 더 크게 다시 말해 주세요.", 422);
  const logprobs = (res as { logprobs?: TokenLogprob[] }).logprobs;
  return json({ text, unclear: unclearChars(text, logprobs) });
});
