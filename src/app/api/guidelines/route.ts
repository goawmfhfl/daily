import { handler, requireUser, json } from "@/lib/api-server";
import { loadGuidelines } from "@/lib/guidelines-server";
import type { GuidelinesData } from "@/lib/guidelines";

/** GET /api/guidelines — 쌓인 행동 지침 · 리포트별 판단 · 반영한 리포트 (셈은 화면에서, lib/guidelines.ts) */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  return json<GuidelinesData>(await loadGuidelines(supabase));
});
