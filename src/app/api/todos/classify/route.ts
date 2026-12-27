import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { classifyTodos } from "@/lib/ai/todo";
import { hasOpenAI } from "@/lib/openai";
import { TODO_BATCH_MAX, type TodoCategory } from "@/lib/todo";

export const maxDuration = 60;

/** POST /api/todos/classify { ids } — 분야가 없는 할 일에 분야를 붙인다 (직접 고른 것은 바꾸지 않는다) */
export const POST = handler(async (req) => {
  const { supabase } = await requireUser();
  const parsed = z.object({ ids: z.array(z.string().uuid()).min(1).max(TODO_BATCH_MAX) }).safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  if (!hasOpenAI()) return json({ categories: {} });
  const { data, error } = await supabase
    .from("todos")
    .select("id,title")
    .in("id", parsed.data.ids)
    .is("category", null)
    .returns<{ id: string; title: string }[]>();
  if (error) return fail(error.message, 500);
  if (!data?.length) return json({ categories: {} });

  const found = await classifyTodos(data);
  const categories: Record<string, TodoCategory> = {};
  await Promise.all(
    [...found].map(async ([id, category]) => {
      const { error: e } = await supabase.from("todos").update({ category }).eq("id", id).is("category", null);
      if (!e) categories[id] = category;
    }),
  );
  return json({ categories });
});
