import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ZH_MAX_INPUT } from "@/lib/constants";
import { polishKorean } from "@/lib/ai/ko-polish";
import { hasOpenAI } from "@/lib/openai";
import type { KoPolish } from "@/lib/types";

const Body = z.object({ text: z.string().trim().min(1).max(ZH_MAX_INPUT) });

/** POST /api/chinese/polish { text } — 번역 전에 한국어를 말투 그대로 다듬은 제안 (저장하지 않음) */
export const POST = handler(async (req) => {
  await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(`문장을 1~${ZH_MAX_INPUT}자로 입력하세요.`);
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);
  return json<KoPolish>(await polishKorean(parsed.data.text));
});
