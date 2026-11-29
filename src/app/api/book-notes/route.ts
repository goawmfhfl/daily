import { z } from "zod";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { BOOK_LIMITS } from "@/lib/library";

const Body = z.object({
  book_id: z.string().uuid(),
  quote: z.string().trim().min(1).max(BOOK_LIMITS.quote),
  thought: z.string().trim().max(BOOK_LIMITS.thought).default(""),
  page: z.string().trim().max(BOOK_LIMITS.page).default(""),
});

/** GET /api/book-notes — 모든 책의 구절과 생각. 구절 모음·책 상세가 함께 쓴다 */
export const GET = handler(async () => {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.from("book_notes").select("*").order("created_at", { ascending: false });
  if (error) return fail(error.message, 500);
  return json({ notes: data ?? [] });
});

export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return fail("구절을 입력하세요.");
  const { data, error } = await supabase
    .from("book_notes")
    .insert({ user_id: user.id, ...parsed.data })
    .select("*")
    .single();
  if (error) return fail(error.message, 500);
  // 서재에서 최근에 손댄 책이 위로 오게
  const { data: book } = await supabase
    .from("books")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", parsed.data.book_id)
    .select("*")
    .single();
  return json({ note: data, book });
});
