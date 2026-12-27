import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SETTINGS, type UserSettings } from "@/lib/constants";
import type {
  EntryWithTags,
  HabitRow,
  HabitCheckRow,
  ReportRow,
} from "@/lib/types";
import type { TodoRow } from "@/lib/todo";

export async function getSettings(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserSettings> {
  const { data } = await supabase
    .from("profiles")
    .select("settings")
    .eq("user_id", userId)
    .maybeSingle();
  return { ...DEFAULT_SETTINGS, ...((data?.settings as Partial<UserSettings>) ?? {}) };
}

export async function saveSettings(
  supabase: SupabaseClient,
  userId: string,
  patch: Partial<UserSettings>,
) {
  const current = await getSettings(supabase, userId);
  const next = { ...current, ...patch };
  const { error } = await supabase
    .from("profiles")
    .upsert({ user_id: userId, settings: next }, { onConflict: "user_id" });
  if (error) throw error;
  return next;
}

export async function fetchEntries(
  supabase: SupabaseClient,
  opts: {
    from?: string;
    to?: string;
    limit?: number;
    ascending?: boolean;
    ids?: string[];
  } = {},
): Promise<EntryWithTags[]> {
  let q = supabase
    .from("entries")
    .select("*, entry_tags(*)")
    .order("entry_date", { ascending: opts.ascending ?? false })
    .order("created_at", { ascending: opts.ascending ?? false });
  if (opts.from) q = q.gte("entry_date", opts.from);
  if (opts.to) q = q.lte("entry_date", opts.to);
  if (opts.ids) q = q.in("id", opts.ids);
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as EntryWithTags[];
}

export async function fetchEntry(
  supabase: SupabaseClient,
  id: string,
): Promise<EntryWithTags | null> {
  const { data } = await supabase
    .from("entries")
    .select("*, entry_tags(*)")
    .eq("id", id)
    .maybeSingle();
  return (data as EntryWithTags) ?? null;
}

export async function fetchHabits(
  supabase: SupabaseClient,
  activeOnly = false,
): Promise<HabitRow[]> {
  let q = supabase.from("habits").select("*").order("sort_order").order("created_at");
  if (activeOnly) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as HabitRow[];
}

export async function fetchHabitChecks(
  supabase: SupabaseClient,
  opts: { from?: string; to?: string } = {},
): Promise<HabitCheckRow[]> {
  let q = supabase.from("habit_checks").select("*");
  if (opts.from) q = q.gte("entry_date", opts.from);
  if (opts.to) q = q.lte("entry_date", opts.to);
  // 꿈 탭은 1년치를 받는다 (활동 10개 × 365일 ≈ 3,650행)
  const { data, error } = await q.limit(20000);
  if (error) throw error;
  return (data ?? []) as HabitCheckRow[];
}

/** 할 일: 아직 안 끝낸 것 전부 + from 뒤에 걸친 것 (하려던 날이나 끝낸 날이 from 이후) */
export async function fetchTodos(
  supabase: SupabaseClient,
  opts: { from?: string } = {},
): Promise<TodoRow[]> {
  let q = supabase.from("todos").select("*").order("sort_order").order("created_at");
  if (opts.from) q = q.or(`status.eq.open,due_date.gte.${opts.from},done_date.gte.${opts.from}`);
  const { data, error } = await q.limit(20000);
  if (error) throw error;
  return (data ?? []) as TodoRow[];
}

export async function fetchReports(
  supabase: SupabaseClient,
  opts: { periodKey?: string; limit?: number } = {},
): Promise<ReportRow[]> {
  let q = supabase
    .from("reports")
    .select("*")
    .order("created_at", { ascending: false });
  if (opts.periodKey) q = q.eq("period_key", opts.periodKey);
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as ReportRow[];
}

export async function fetchReport(
  supabase: SupabaseClient,
  id: string,
): Promise<ReportRow | null> {
  const { data } = await supabase
    .from("reports")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  return (data as ReportRow) ?? null;
}
