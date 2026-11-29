import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { BOOK_LIMITS, BOOK_STATUSES } from "@/lib/library";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const Body = z.object({
  title: z.string().trim().min(1).max(BOOK_LIMITS.title),
  author: z.string().trim().max(BOOK_LIMITS.author).default(""),
  status: z.enum(BOOK_STATUSES).default("reading"),
  started_on: day.nullable().optional(),
  finished_on: day.nullable().optional(),
});

/** GET /api/books — 내 책 전체 (독후감·AI 정리 포함). 서재·독후감·책 상세가 함께 쓴다 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("books").select("*").order("updated_at", { ascending: false });
  if (error) return fail(error.message, 500);
  return json({ books: data ?? [] });
});

/** POST /api/books — 책 추가 (표지는 만든 뒤 따로 올린다) */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("책 제목을 입력하세요.");
  const { data, error } = await supabase
    .from("books")
    .insert({ user_id: user.id, ...parsed.data })
    .select("*")
    .single();
  if (error) return fail(error.message, 500);
  return json({ book: data });
});
