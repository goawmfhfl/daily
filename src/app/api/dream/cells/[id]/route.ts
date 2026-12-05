import { handler, requireUser, json, fail } from "@/lib/api-server";
import { normCell } from "@/lib/dream-server";
import { CellFields, DateKey, HabitLink, dbFail } from "@/lib/dream-api";
import { applyHabitLink } from "@/lib/dream-habit";
import type { DreamCellRow, HabitRow } from "@/lib/types";

const Patch = CellFields.partial().extend({
  done_on: DateKey.nullable().optional(),
  habit: HabitLink.optional(),
});

/**
 * PATCH /api/dream/cells/[id] — 칸 고치기 · 끝냄(done_on) · 종류 바꾸기 · 지속활동 잇기/끊기.
 * 종류를 바꿔도 예전 기록(체크·값)은 남고 진척 계산에서만 빠진다. 반복이 아니게 되면 지속활동은 끊기만 한다.
 */
export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase, user } = await requireUser();
  const parsed = Patch.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { habit: link, ...b } = parsed.data;

  const { data: cur } = await supabase
    .from("dream_cells")
    .select("*")
    .eq("id", id)
    .is("archived_at", null)
    .maybeSingle<DreamCellRow>();
  if (!cur) return fail("칸을 찾지 못했어요.", 404);
  const kind = b.kind ?? cur.kind;

  const patch: Record<string, unknown> = {};
  for (const k of ["title", "kind", "due_on", "done_on", "unit", "start_value", "target_value", "measure"] as const) {
    if (b[k] !== undefined) patch[k] = b[k];
  }
  if (b.note !== undefined) patch.note = b.note || null;
  if (b.unit !== undefined) patch.unit = b.unit || null;

  let habit: HabitRow | null = null;
  let created = false;
  if (kind !== "habit") {
    patch.habit_id = null;
  } else if (link?.mode === "unlink") {
    patch.habit_id = null;
  } else if (link) {
    const res = await applyHabitLink(supabase, user.id, link, b.title ?? cur.title, id);
    if ("error" in res) return res.error;
    habit = res.habit;
    created = res.created;
    patch.habit_id = habit.id;
  } else if (cur.kind !== "habit") {
    return fail("지속활동을 고르거나 새로 만드세요.");
  }
  if (kind === "number") {
    const target = b.target_value !== undefined ? b.target_value : cur.target_value;
    if (target === null || target === undefined) return fail("목표값을 입력하세요.");
    if (!(b.measure ?? cur.measure)) patch.measure = "latest";
  }

  const { data, error } = await supabase.from("dream_cells").update(patch).eq("id", id).select("*").single();
  if (error) {
    if (created && habit) await supabase.from("habits").delete().eq("id", habit.id);
    return dbFail(error);
  }
  return json({ cell: normCell(data as DreamCellRow), habit });
});

/**
 * DELETE /api/dream/cells/[id]?habit=delete — 칸 보관. 지난 기록은 남는다.
 * &permanent=1 이면 보관이 아니라 삭제: 칸과 그 값·메모·감정 연결까지 지운다 (보관한 칸도 지울 수 있다).
 * habit=delete 면 이어진 지속활동도 지운다 (그 체크 기록까지 지워진다). 아니면 지속활동은 그대로.
 */
export const DELETE = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const sp = new URL(req.url).searchParams;
  const dropHabit = sp.get("habit") === "delete";
  if (sp.get("permanent") === "1") {
    const { data, error } = await supabase.from("dream_cells").delete().eq("id", id).select("habit_id").maybeSingle<{ habit_id: string | null }>();
    if (error) return dbFail(error);
    if (!data) return fail("칸을 찾지 못했어요.", 404);
    if (dropHabit && data.habit_id) {
      const { error: habitErr } = await supabase.from("habits").delete().eq("id", data.habit_id);
      if (habitErr) return dbFail(habitErr);
    }
    return json({ ok: true, deleted: true, habit_deleted: dropHabit && !!data.habit_id ? data.habit_id : null });
  }
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("dream_cells")
    .update({ archived_at: now })
    .eq("id", id)
    .is("archived_at", null)
    .select("habit_id")
    .maybeSingle<{ habit_id: string | null }>();
  if (error) return dbFail(error);
  if (!data) return fail("칸을 찾지 못했어요.", 404);
  if (dropHabit && data.habit_id) {
    const { error: habitErr } = await supabase.from("habits").delete().eq("id", data.habit_id);
    if (habitErr) return dbFail(habitErr);
  }
  return json({ ok: true, archived_at: now, habit_deleted: dropHabit && !!data.habit_id ? data.habit_id : null });
});
