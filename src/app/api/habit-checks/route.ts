import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchHabitChecks } from "@/lib/data";
import { NOTE_MAX } from "@/lib/habit-note";

const Body = z.object({
  habit_id: z.string().uuid(),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  done: z.boolean(),
  /** 못 했어요 (done 이 true 면 무시). 안 보내면 false */
  missed: z.boolean().optional(),
  /** 있으면 메모도 함께 저장 (빈 글이면 지운다). 없으면 메모는 그대로 */
  note: z.string().max(NOTE_MAX * 2).nullable().optional(),
});

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** GET /api/habit-checks?from=yyyy-MM-dd&to=yyyy-MM-dd */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const sp = new URL(req.url).searchParams;
  const from = DateKey.safeParse(sp.get("from"));
  const to = DateKey.safeParse(sp.get("to"));
  const checks = await fetchHabitChecks(supabase, {
    from: from.success ? from.data : undefined,
    to: to.success ? to.data : undefined,
  });
  return json({ checks });
});

/**
 * PUT /api/habit-checks — 날짜별 체크 upsert: 했어요(done) · 못 했어요(missed) · 체크 안 함(둘 다 false).
 * note 를 보내면 메모도 (체크를 풀어도 메모는 남는다)
 */
export const PUT = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { note, missed, ...check } = parsed.data;
  const row: Record<string, unknown> = { ...check, missed: !check.done && !!missed, user_id: user.id };
  if (note !== undefined) {
    const text = note?.trim() ?? "";
    if (text.length > NOTE_MAX) return fail(`메모는 ${NOTE_MAX}자까지 남길 수 있어요.`);
    row.note = text || null;
    row.noted_at = text ? new Date().toISOString() : null;
  }
  const { error } = await supabase.from("habit_checks").upsert(row, { onConflict: "habit_id,entry_date" });
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});
