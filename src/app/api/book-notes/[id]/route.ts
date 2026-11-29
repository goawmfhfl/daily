import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { BOOK_LIMITS } from "@/lib/library";

const Patch = z.object({
  quote: z.string().trim().min(1).max(BOOK_LIMITS.quote).optional(),
  thought: z.string().trim().max(BOOK_LIMITS.thought).optional(),
  page: z.string().trim().max(BOOK_LIMITS.page).optional(),
});

export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return fail("구절은 비워 둘 수 없어요.");
  const { data, error } = await supabase.from("book_notes").update(parsed.data).eq("id", id).select("*").single();
  if (error) return fail(error.message, 500);
  return json({ note: data });
});

export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { error } = await supabase.from("book_notes").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  return json({ ok: true });
});
