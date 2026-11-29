import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { BOOK_LIMITS, BOOK_STATUSES } from "@/lib/library";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const Patch = z.object({
  title: z.string().trim().min(1).max(BOOK_LIMITS.title).optional(),
  author: z.string().trim().max(BOOK_LIMITS.author).optional(),
  status: z.enum(BOOK_STATUSES).optional(),
  started_on: day.nullable().optional(),
  finished_on: day.nullable().optional(),
  review: z.string().max(BOOK_LIMITS.review).optional(),
});

export const PATCH = handler(async (req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const parsed = Patch.safeParse(await req.json());
  if (!parsed.success) return fail("입력이 올바르지 않습니다.");
  const patch: Record<string, unknown> = { ...parsed.data };
  // 독후감이 바뀐 시각: AI 정리가 낡았는지 판단하는 기준
  if (parsed.data.review !== undefined) patch.review_updated_at = new Date().toISOString();
  const { data, error } = await supabase.from("books").update(patch).eq("id", id).select("*").single();
  if (error) return fail(error.message, 500);
  return json({ book: data });
});

/** 책을 지우면 구절은 cascade, 표지 파일은 여기서 함께 지운다 */
export const DELETE = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  const { data: book } = await supabase.from("books").select("cover_path").eq("id", id).maybeSingle<{ cover_path: string | null }>();
  const { error } = await supabase.from("books").delete().eq("id", id);
  if (error) return fail(error.message, 500);
  if (book?.cover_path) await supabase.storage.from("book-covers").remove([book.cover_path]);
  return json({ ok: true });
});
