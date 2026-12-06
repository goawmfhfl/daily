import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { fail } from "@/lib/api-server";
import { todayKey } from "@/lib/utils";
import { frequencyColumns } from "@/lib/habit-schema";
import type { HabitLink } from "@/lib/dream-api";
import type { HabitRow } from "@/lib/types";

/**
 * 반복 칸의 지속활동 정하기. new: 칸 이름으로 지속활동을 만든다 (맨 뒤 순서) · link: 이미 있는 것.
 * 다른 칸에 이어진 지속활동이면 막는다 (지속활동 하나는 칸 하나에만).
 */
export async function applyHabitLink(
  supabase: SupabaseClient,
  userId: string,
  link: Exclude<z.infer<typeof HabitLink>, { mode: "unlink" }>,
  title: string,
  exceptCellId?: string,
): Promise<{ habit: HabitRow; created: boolean } | { error: Response }> {
  if (link.mode === "link") {
    const { data: habit } = await supabase.from("habits").select("*").eq("id", link.habit_id).maybeSingle<HabitRow>();
    if (!habit) return { error: fail("지속활동을 찾지 못했어요.", 404) };
    let q = supabase.from("dream_cells").select("id").eq("habit_id", habit.id).is("archived_at", null);
    if (exceptCellId) q = q.neq("id", exceptCellId);
    const { data: taken } = await q.limit(1);
    if (taken?.length) return { error: fail("그 지속활동은 이미 다른 칸에 이어져 있어요.", 409) };
    return { habit, created: false };
  }
  const { data: last } = await supabase
    .from("habits")
    .select("sort_order")
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle<{ sort_order: number }>();
  const { data: habit, error } = await supabase
    .from("habits")
    .insert({
      user_id: userId,
      name: title.slice(0, 60),
      started_at: todayKey(),
      weekdays: link.weekdays,
      ...(link.emoji ? { emoji: link.emoji } : {}),
      ...frequencyColumns(link),
      sort_order: (last?.sort_order ?? -1) + 1,
    })
    .select("*")
    .single<HabitRow>();
  if (error || !habit) return { error: fail(error?.message ?? "지속활동을 만들지 못했어요.", 500) };
  return { habit, created: true };
}
