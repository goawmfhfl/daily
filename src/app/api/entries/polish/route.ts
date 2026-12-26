import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ENTRY_POLISH_MAX } from "@/lib/constants";
import { polishEntry } from "@/lib/ai/entry-polish";
import { hasOpenAI } from "@/lib/openai";
import type { KoPolish } from "@/lib/types";

/** 긴 글은 다시 쓰는 데 오래 걸린다 */
export const maxDuration = 120;

const Body = z.object({ text: z.string().trim().min(1).max(ENTRY_POLISH_MAX) });

/** POST /api/entries/polish { text } — 쓰는 중인 기록을 문맥과 말투는 그대로 두고 업그레이드한 글 (저장하지 않는다) */
export const POST = handler(async (req) => {
  await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(`글을 1~${ENTRY_POLISH_MAX.toLocaleString("ko-KR")}자로 입력하세요.`);
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);
  return json<KoPolish>(await polishEntry(parsed.data.text));
});
