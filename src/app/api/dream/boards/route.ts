import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { loadDream } from "@/lib/dream-server";
import { Color, Emoji, Slot, dbFail } from "@/lib/dream-api";
import { numberValue, buildCtx } from "@/lib/dream-progress";
import { todayKey } from "@/lib/utils";
import type { DreamData, HabitRow } from "@/lib/types";

const Body = z.object({
  dream: z.string().trim().max(200),
  /** 처음 만들 때 고른 카테고리 */
  categories: z
    .array(z.object({ position: Slot, name: z.string().trim().min(1).max(20), emoji: Emoji.optional(), color: Color.optional() }))
    .max(8)
    .default([]),
  /** 이미 있는 지속활동을 카테고리(자리)에 넣기 */
  habits: z.array(z.object({ habit_id: z.string().uuid(), position: Slot })).max(64).default([]),
  /** 새 판 시작: 지금 판을 복사하고 보관 */
  renew: z.boolean().default(false),
});

/**
 * POST /api/dream/boards — 첫 판 만들기, 또는 새 판 시작(renew).
 * 새 판은 지금 판의 카테고리와 칸을 복사한다. 끝낸 한 번 칸은 빼고, 숫자 칸은 지금 값에서 이어간다.
 * 옛 판은 카테고리·칸까지 같은 시각으로 보관해 지난 진척이 그대로 남는다.
 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const body = parsed.data;
  const current = await loadDream(supabase);

  if (!body.renew) {
    if (current.board) return fail("이미 쓰는 판이 있어요.", 409);
    const positions = body.categories.map((c) => c.position);
    if (new Set(positions).size !== positions.length) return fail("카테고리 자리가 겹쳐요.");
    const { data: board, error } = await supabase
      .from("dream_boards")
      .insert({ user_id: user.id, dream: body.dream, started_on: todayKey() })
      .select("*")
      .single();
    if (error || !board) return dbFail(error ?? { message: "판을 만들지 못했습니다." });
    if (body.categories.length) {
      const { data: cats, error: catErr } = await supabase
        .from("dream_categories")
        .insert(body.categories.map((c) => ({ ...c, board_id: board.id, user_id: user.id })))
        .select("*");
      if (catErr) return dbFail(catErr);
      // 지속활동을 반복 칸으로 (카테고리마다 비어 있는 앞자리부터)
      if (body.habits.length) {
        const { data: habitRows } = await supabase.from("habits").select("*").in("id", body.habits.map((h) => h.habit_id));
        const habits = new Map(((habitRows ?? []) as HabitRow[]).map((h) => [h.id, h]));
        const used = new Map<string, number>();
        const rows = [];
        for (const h of body.habits) {
          const cat = cats?.find((c) => c.position === h.position);
          const habit = habits.get(h.habit_id);
          if (!cat || !habit) continue;
          const pos = used.get(cat.id) ?? 0;
          if (pos > 7) continue;
          used.set(cat.id, pos + 1);
          rows.push({
            category_id: cat.id,
            user_id: user.id,
            position: pos,
            title: habit.name.slice(0, 40),
            kind: "habit",
            habit_id: habit.id,
          });
        }
        if (rows.length) {
          const { error: cellErr } = await supabase.from("dream_cells").insert(rows);
          if (cellErr) return dbFail(cellErr);
        }
      }
    }
    return json<DreamData>(await loadDream(supabase));
  }

  // ── 새 판 시작 ──
  if (!current.board) return fail("아직 판이 없어요.", 404);
  const now = new Date().toISOString();
  const today = todayKey();
  const liveCats = current.categories.filter((c) => !c.archived_at);
  const liveCells = current.cells.filter((c) => !c.archived_at && liveCats.some((k) => k.id === c.category_id));
  const ctx = buildCtx(current, [], [], today);

  const archive = await Promise.all([
    supabase.from("dream_cells").update({ archived_at: now }).in("id", liveCells.map((c) => c.id)),
    supabase.from("dream_categories").update({ archived_at: now }).in("id", liveCats.map((c) => c.id)),
    supabase.from("dream_boards").update({ archived_at: now }).eq("id", current.board.id),
  ]);
  const archErr = archive.find((r) => r.error)?.error;
  if (archErr) return dbFail(archErr);

  const { data: board, error } = await supabase
    .from("dream_boards")
    .insert({ user_id: user.id, dream: body.dream || current.board.dream, note: current.board.note, started_on: today })
    .select("*")
    .single();
  if (error || !board) return dbFail(error ?? { message: "새 판을 만들지 못했습니다." });

  if (liveCats.length) {
    const { data: cats, error: catErr } = await supabase
      .from("dream_categories")
      .insert(
        liveCats.map((c) => ({
          board_id: board.id,
          user_id: user.id,
          position: c.position,
          name: c.name,
          emoji: c.emoji,
          color: c.color,
          vision: c.vision,
        })),
      )
      .select("*");
    if (catErr) return dbFail(catErr);
    const catMap = new Map(liveCats.map((old) => [old.id, cats?.find((n) => n.position === old.position)?.id]));
    const keep = liveCells.filter((c) => !(c.kind === "task" && c.done_on));
    if (keep.length) {
      const { data: newCells, error: cellErr } = await supabase
        .from("dream_cells")
        .insert(
          keep.map((c) => {
            const carried =
              c.kind === "number" ? numberValue(c, ctx.logs.get(c.id), today) : null;
            return {
              category_id: catMap.get(c.category_id),
              user_id: user.id,
              position: c.position,
              title: c.title,
              kind: c.kind,
              note: c.note,
              habit_id: c.habit_id,
              due_on: c.due_on,
              unit: c.unit,
              // 숫자 칸은 지금 값에서 이어간다 (누적이면 지금까지의 합이 새 시작값)
              start_value: c.kind === "number" ? carried : c.start_value,
              target_value: c.target_value,
              measure: c.measure,
            };
          }),
        )
        .select("id, position, category_id");
      if (cellErr) return dbFail(cellErr);
      // 감정 요인 잇기도 옮긴다
      const newId = new Map(
        keep.map((old) => [
          old.id,
          newCells?.find((n) => n.category_id === catMap.get(old.category_id) && n.position === old.position)?.id,
        ]),
      );
      const links = current.cellFactors
        .filter((f) => newId.get(f.cell_id))
        .map((f) => ({ cell_id: newId.get(f.cell_id)!, entity_id: f.entity_id, user_id: user.id }));
      if (links.length) await supabase.from("dream_cell_factors").insert(links);
    }
  }
  return json<DreamData>(await loadDream(supabase));
});
