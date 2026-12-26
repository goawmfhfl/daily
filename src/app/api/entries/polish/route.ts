import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { ENTRY_POLISH_MAX } from "@/lib/constants";
import { polishDialogue, polishEntry } from "@/lib/ai/entry-polish";
import { hasOpenAI } from "@/lib/openai";
import type { DialoguePolish, KoPolish } from "@/lib/types";

/** 긴 글은 다시 쓰는 데 오래 걸린다 */
export const maxDuration = 120;

const Body = z.union([
  z.object({ text: z.string().trim().min(1).max(ENTRY_POLISH_MAX) }),
  z.object({
    lines: z
      .array(z.object({ speaker: z.string().max(20), text: z.string().trim().min(1) }))
      .min(1)
      .refine((lines) => lines.reduce((n, l) => n + l.text.length, 0) <= ENTRY_POLISH_MAX),
  }),
]);

/**
 * POST /api/entries/polish — 쓰는 중인 기록을 문맥과 말투는 그대로 두고 업그레이드한 글 (저장하지 않는다)
 * - { text } 자유 메모 → KoPolish
 * - { lines } 셀프 대화 → DialoguePolish (같은 순서, 같은 개수)
 */
export const POST = handler(async (req) => {
  await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail(`글을 1~${ENTRY_POLISH_MAX.toLocaleString("ko-KR")}자로 입력하세요.`);
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);
  if ("lines" in parsed.data) return json<DialoguePolish>(await polishDialogue(parsed.data.lines));
  return json<KoPolish>(await polishEntry(parsed.data.text));
});
