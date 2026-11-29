import { handler, requireUser, json, fail } from "@/lib/api-server";
import { generateBookInsight } from "@/lib/ai/book-insight";
import { hasOpenAI } from "@/lib/openai";
import type { BookNoteRow, BookRow } from "@/lib/types";

export const maxDuration = 120;

/** POST /api/books/[id]/insight — 구절·생각·독후감으로 AI 인사이트 정리를 만들어 저장 */
export const POST = handler(async (_req, { params }) => {
  const { id } = await params;
  const { supabase } = await requireUser();
  if (!hasOpenAI()) return fail("OPENAI_API_KEY 가 설정되지 않아 정리할 수 없습니다.", 503);

  const [{ data: book }, { data: notes, error: notesErr }] = await Promise.all([
    supabase.from("books").select("*").eq("id", id).maybeSingle<BookRow>(),
    supabase.from("book_notes").select("*").eq("book_id", id),
  ]);
  if (!book) return fail("책을 찾을 수 없습니다.", 404);
  if (notesErr) return fail(notesErr.message, 500);
  if (!notes?.length) return fail("구절을 하나 이상 남기면 정리할 수 있어요.");

  const { insight, model } = await generateBookInsight(book, notes as BookNoteRow[]);
  const { data, error } = await supabase
    .from("books")
    .update({ insight, insight_at: new Date().toISOString(), insight_model: model })
    .eq("id", id)
    .select("*")
    .single();
  if (error) return fail(error.message, 500);
  return json({ book: data });
});
