import { handler, requireUser, json, fail } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { backfillFactors } from "@/lib/entry-factors-server";
import type { BackfillResponse } from "@/lib/types";

// 기록 4개를 읽는 데 15~20초. 한 번에 12개까지 (사전이 작을 땐 차례로라 더 걸린다)
export const maxDuration = 300;
const LIMIT = 12;

/** POST /api/entry-factors/backfill — 밀린 기록의 요인을 몇 개 뽑고 남은 수를 돌려준다 */
export const POST = handler(async () => {
  const { supabase, user } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 없어 요인을 찾을 수 없어요.", 400);
  const res = await backfillFactors(supabase, user.id, LIMIT);
  return json<BackfillResponse>(res);
});
