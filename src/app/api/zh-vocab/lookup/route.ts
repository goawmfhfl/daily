import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ZH_VOCAB_MAX_INPUT } from "@/lib/constants";
import { hasOpenAI } from "@/lib/openai";
import { lookupZh } from "@/lib/ai/zh-lookup";

const Body = z.object({
  text: z.string().trim().min(1).max(ZH_VOCAB_MAX_INPUT),
  context: z.string().trim().max(400).nullable().optional(),
});

/** POST /api/zh-vocab/lookup — 드래그한 중국어의 병음 · 품사 · 문맥 속 뜻 · 그 문장의 해석 (저장하지 않는다) */
export const POST = handler(async (req) => {
  await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았어요.", 503);
  const { text, context } = parsed.data;
  const result = await lookupZh(text, context || null);
  return json({ result });
});
