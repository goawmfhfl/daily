import { handler, requireUser, json } from "@/lib/api-server";
import { hasOpenAI } from "@/lib/openai";
import { pendingEntries } from "@/lib/entry-factors-server";
import type { EntryFactorRow, EntryFactorsResponse, FactorEntityRow } from "@/lib/types";

/**
 * GET /api/entry-factors — 감정 요인 전체 + 요인 사전 + 밀린 기록 수.
 * 클라이언트가 한 번 받아 두고 기록 캐시와 이어 주·월로 센다.
 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const [factors, entities, state] = await Promise.all([
    supabase.from("entry_factors").select("*").order("created_at").limit(50000),
    supabase.from("factor_entities").select("*").order("created_at"),
    pendingEntries(supabase),
  ]);
  if (factors.error) throw factors.error;
  if (entities.error) throw entities.error;
  return json<EntryFactorsResponse>({
    factors: (factors.data ?? []) as EntryFactorRow[],
    entities: (entities.data ?? []) as FactorEntityRow[],
    pending: hasOpenAI() ? state.pending.length : 0,
    aiAvailable: hasOpenAI(),
  });
});
