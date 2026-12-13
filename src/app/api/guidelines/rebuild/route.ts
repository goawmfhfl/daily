import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchReports } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import { rebuildGuidelines } from "@/lib/ai/guidelines";
import { loadGuidelines, saveRebuiltGuidelines } from "@/lib/guidelines-server";
import type { GuidelinesData } from "@/lib/guidelines";

export const maxDuration = 300;

/**
 * POST /api/guidelines/rebuild — 지난 리포트 전부로 행동 지침을 다시 만든다 (사용자가 눌렀을 때만).
 * AI 가 끝난 뒤에만 지금 지침을 지우므로, 실패하면 지침은 그대로다.
 */
export const POST = handler(async () => {
  const { supabase, user } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않았습니다.", 503);

  const reports = (await fetchReports(supabase)).reverse();
  if (!reports.length) return fail("아직 리포트가 없습니다.");

  const { groups } = await rebuildGuidelines(reports);
  await saveRebuiltGuidelines(supabase, user.id, reports, groups);
  return json<GuidelinesData>(await loadGuidelines(supabase));
});
