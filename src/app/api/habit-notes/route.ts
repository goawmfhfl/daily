import { handler, requireUser, json, fail } from "@/lib/api-server";
import type { HabitCheckRow } from "@/lib/types";

/** GET /api/habit-notes — 체크하고 남긴 메모 전체 (했어요 · 못 했어요로 체크한 날만, 최근부터) */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase
    .from("habit_checks")
    .select("*")
    .or("done.eq.true,missed.eq.true")
    .not("note", "is", null)
    .order("entry_date", { ascending: false })
    .order("noted_at", { ascending: false })
    .limit(5000);
  if (error) return fail(error.message, 500);
  return json({ notes: (data ?? []) as HabitCheckRow[] });
});
