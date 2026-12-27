import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchTodos } from "@/lib/data";
import { TODO_BATCH_MAX, TODO_CATEGORIES, TODO_REASONS, TODO_TITLE_MAX, applyTodoAction, type TodoRow } from "@/lib/todo";
import { TODO_WINDOW_DAYS } from "@/lib/todo-stats";
import { addDaysKey, todayKey } from "@/lib/utils";

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Title = z.string().trim().min(1).max(TODO_TITLE_MAX);
const Ids = z.array(z.string().uuid()).min(1).max(TODO_BATCH_MAX);

const Create = z.object({
  items: z
    .array(z.object({ id: z.string().uuid(), title: Title, due_date: DateKey, sort_order: z.number().int() }))
    .min(1)
    .max(TODO_BATCH_MAX),
});

const Patch = z.object({
  ids: Ids,
  action: z.discriminatedUnion("type", [
    z.object({ type: z.literal("done"), on: DateKey }),
    z.object({ type: z.literal("reopen") }),
    z.object({ type: z.literal("drop") }),
    z.object({ type: z.literal("move"), to: DateKey, on: DateKey }),
    z.object({ type: z.literal("unmove") }),
    z.object({ type: z.literal("reason"), reason: z.enum(TODO_REASONS).nullable() }),
    z.object({
      type: z.literal("edit"),
      title: Title.optional(),
      important: z.boolean().optional(),
      category: z.enum(TODO_CATEGORIES).nullable().optional(),
      sort_order: z.number().int().optional(),
    }),
  ]),
});

/** GET /api/todos — 아직 안 끝낸 것 전부 + 돌아보는 기간(8주)에 걸친 것 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  // 서버 시각과 기기 날짜가 하루 어긋날 수 있어 하루 넉넉히
  const from = addDaysKey(todayKey(), -(TODO_WINDOW_DAYS + 1));
  return json({ todos: await fetchTodos(supabase, { from }) });
});

/** POST /api/todos { items } — 추가 (여러 줄을 한 번에). id 는 화면에서 만든다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Create.safeParse(await req.json());
  if (!parsed.success) return fail("할 일을 입력하세요.");
  const { data, error } = await supabase
    .from("todos")
    .insert(parsed.data.items.map((t) => ({ ...t, origin_date: t.due_date, user_id: user.id })))
    .select("*");
  if (error) return fail(error.message, 500);
  return json({ todos: data });
});

/** PATCH /api/todos { ids, action } — 끝냄 · 미루기 · 안 하기 · 고치기 (여러 개를 한 번에) */
export const PATCH = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { ids, action } = parsed.data;
  const { data: rows, error } = await supabase.from("todos").select("*").in("id", ids).returns<TodoRow[]>();
  if (error) return fail(error.message, 500);
  if (!rows?.length) return fail("할 일을 찾지 못했어요.", 404);
  const now = new Date().toISOString();
  const results = await Promise.all(
    rows.flatMap((t) => {
      const patch = applyTodoAction(t, action, now);
      return Object.keys(patch).length ? [supabase.from("todos").update({ ...patch, updated_at: now }).eq("id", t.id)] : [];
    }),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return fail(failed.error.message, 500);
  return json({ ok: true });
});

/** PUT /api/todos { order } — 끌어서 바꾼 순서 */
export const PUT = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = z.object({ order: z.array(z.object({ id: z.string().uuid(), sort_order: z.number().int() })).min(1).max(200) }).safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const results = await Promise.all(
    parsed.data.order.map((o) => supabase.from("todos").update({ sort_order: o.sort_order }).eq("id", o.id)),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) return fail(failed.error.message, 500);
  return json({ ok: true });
});

/** DELETE /api/todos { ids } — 잘못 적은 것을 지운다 (이력도 함께 사라진다) */
export const DELETE = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = z.object({ ids: Ids }).safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const { error } = await supabase.from("todos").delete().in("id", parsed.data.ids);
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});
