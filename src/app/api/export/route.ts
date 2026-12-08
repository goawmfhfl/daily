import { handler, requireUser } from "@/lib/api-server";

/** GET /api/export — 내 데이터 전체를 JSON 으로 내려받기 */
export const GET = handler(async () => {
  const { supabase, user } = await requireUser();
  const [entries, tags, habits, checks, reports, evidence, zhPhrases, zhTranslations, zhVocab, hskSets, hskAttempts, hskWrong, books, bookNotes, factorEntities, entryFactors, periodInsights, dreamBoards, dreamCategories, dreamCells, dreamLogs, dreamReviews, dreamCellFactors, habitNoteInsights, talkSessions] = await Promise.all([
    supabase.from("entries").select("*").order("entry_date"),
    supabase.from("entry_tags").select("*"),
    supabase.from("habits").select("*"),
    supabase.from("habit_checks").select("*"),
    supabase.from("reports").select("*").order("created_at"),
    supabase.from("report_evidence").select("*"),
    supabase.from("zh_phrases").select("*").order("created_at"),
    supabase.from("zh_translations").select("*"),
    supabase.from("zh_vocab").select("*").order("created_at"),
    supabase.from("hsk_sets").select("*").order("created_at"),
    supabase.from("hsk_attempts").select("*").order("created_at"),
    supabase.from("hsk_wrong").select("*").order("created_at"),
    supabase.from("books").select("*").order("created_at"),
    supabase.from("book_notes").select("*").order("created_at"),
    supabase.from("factor_entities").select("*").order("created_at"),
    supabase.from("entry_factors").select("*").order("created_at"),
    supabase.from("period_insights").select("*").order("period_start"),
    supabase.from("dream_boards").select("*").order("created_at"),
    supabase.from("dream_categories").select("*").order("created_at"),
    supabase.from("dream_cells").select("*").order("created_at"),
    supabase.from("dream_logs").select("*").order("log_date"),
    supabase.from("dream_reviews").select("*").order("period_start"),
    supabase.from("dream_cell_factors").select("*"),
    supabase.from("habit_note_insights").select("*").order("created_at"),
    supabase.from("talk_sessions").select("*").order("created_at"),
  ]);
  const payload = {
    exported_at: new Date().toISOString(),
    user_id: user.id,
    entries: entries.data ?? [],
    entry_tags: tags.data ?? [],
    habits: habits.data ?? [],
    habit_checks: checks.data ?? [],
    habit_note_insights: habitNoteInsights.data ?? [],
    reports: reports.data ?? [],
    report_evidence: evidence.data ?? [],
    zh_phrases: zhPhrases.data ?? [],
    zh_translations: zhTranslations.data ?? [],
    zh_vocab: zhVocab.data ?? [],
    hsk_sets: hskSets.data ?? [],
    hsk_attempts: hskAttempts.data ?? [],
    hsk_wrong: hskWrong.data ?? [],
    books: books.data ?? [],
    book_notes: bookNotes.data ?? [],
    factor_entities: factorEntities.data ?? [],
    entry_factors: entryFactors.data ?? [],
    period_insights: periodInsights.data ?? [],
    dream_boards: dreamBoards.data ?? [],
    dream_categories: dreamCategories.data ?? [],
    dream_cells: dreamCells.data ?? [],
    dream_logs: dreamLogs.data ?? [],
    dream_reviews: dreamReviews.data ?? [],
    dream_cell_factors: dreamCellFactors.data ?? [],
    talk_sessions: talkSessions.data ?? [],
  };
  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="daily-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
});
