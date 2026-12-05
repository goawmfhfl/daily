import { createHash } from "node:crypto";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { handler, requireUser, json, fail } from "@/lib/api-server";
import { fetchEntries, fetchHabitChecks, fetchHabits } from "@/lib/data";
import { hasOpenAI } from "@/lib/openai";
import { loadDream } from "@/lib/dream-server";
import { buildCtx, monthEndKey, periodSummary, reviewOf, shiftMonth } from "@/lib/dream-progress";
import { buildFactorIndex } from "@/lib/emotion-timeline";
import { generateDreamStory, storyInput, STORY_MIN_DAYS, type StoryQuote } from "@/lib/ai/dream-story";
import { addDaysKey } from "@/lib/utils";
import type { DreamReviewRow, DreamStoryResponse, EntryFactorRow, FactorEntityRow } from "@/lib/types";

export const maxDuration = 120;

const Month = z.string().regex(/^\d{4}-\d{2}-01$/);
const Today = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Query = z.object({ board: z.string().uuid(), month: Month, today: Today });

/** 그달을 화면과 같은 방식으로 센다 + 실천과 이어진 기록의 인용 + 입력 지문 */
async function load(supabase: SupabaseClient, boardId: string, month: string, today: string) {
  const data = await loadDream(supabase, boardId);
  if (!data.board || data.board.id !== boardId) return null;
  const end = monthEndKey(month);
  const asOf = end < today ? end : today;
  // 꾸준함은 그날까지 최근 4주, 지난달 말 값도 함께 보므로 넉넉히 읽는다
  const [habits, checks] = await Promise.all([
    fetchHabits(supabase),
    fetchHabitChecks(supabase, { from: addDaysKey(shiftMonth(month, -1), -28), to: asOf }),
  ]);
  // 오늘은 실제 오늘: 끝난 달은 그달 말 기준으로, 그 뒤에 보관한 카테고리·칸도 그달엔 살아 있던 것으로 센다 (화면과 같음)
  const ctx = buildCtx(data, habits, checks, today);
  const sum = periodSummary(data, ctx, "month", month);
  const review = reviewOf(data.reviews, "month", month);

  // 실천 칸과 이어진 감정 요인이 그달 기록에 나온 곳 → 인용 (칸마다 최근 2개, 모두 8개까지)
  const quotes: StoryQuote[] = [];
  if (data.cellFactors.length) {
    const entries = (await fetchEntries(supabase, { from: month, to: asOf })).filter((e) => !e.risk_flag);
    if (entries.length) {
      const [factors, entities] = await Promise.all([
        supabase
          .from("entry_factors")
          .select("*")
          .in(
            "entry_id",
            entries.map((e) => e.id),
          )
          .limit(20000),
        supabase.from("factor_entities").select("*"),
      ]);
      if (factors.error) throw factors.error;
      if (entities.error) throw entities.error;
      const index = buildFactorIndex((factors.data ?? []) as EntryFactorRow[], (entities.data ?? []) as FactorEntityRow[]);
      const live = new Set(data.cells.filter((c) => !c.archived_at).map((c) => c.id));
      const cellsByEntity = new Map<string, string[]>();
      for (const f of data.cellFactors) {
        if (!live.has(f.cell_id)) continue;
        const ent = index.entity(f.entity_id);
        if (!ent || ent.hidden) continue;
        cellsByEntity.set(ent.id, [...(cellsByEntity.get(ent.id) ?? []), f.cell_id]);
      }
      const title = new Map(data.cells.map((c) => [c.id, c.title]));
      const perCell = new Map<string, number>();
      const sorted = [...entries].sort((a, b) => (a.entry_date < b.entry_date ? 1 : -1));
      for (const e of sorted) {
        for (const f of index.byEntry.get(e.id) ?? []) {
          for (const cellId of cellsByEntity.get(f.entity_id) ?? []) {
            if (quotes.length >= 8 || (perCell.get(cellId) ?? 0) >= 2 || !f.quote) continue;
            if (quotes.some((q) => q.entry_id === e.id && q.quote === f.quote)) continue;
            perCell.set(cellId, (perCell.get(cellId) ?? 0) + 1);
            quotes.push({ entry_id: e.id, date: e.entry_date, quote: f.quote, cell: title.get(cellId) ?? "", emotion: f.emotion });
          }
        }
      }
      quotes.sort((a, b) => (a.date < b.date ? -1 : 1));
    }
  }

  const prev = reviewOf(data.reviews, "month", shiftMonth(month, -1));
  const input = storyInput(data.board.dream, sum, review, quotes, prev?.story?.overview ?? null);
  // 지난달 이야기는 지문에서 뺀다 (지난달을 다시 써도 이달이 "새로 반영"으로 바뀌지 않게)
  const sig = createHash("sha1").update(storyInput(data.board.dream, sum, review, quotes, null)).digest("hex").slice(0, 16);
  return { data, sum, review, quotes, input, sig };
}

/** GET /api/dream/story?board=&month=yyyy-MM-01&today= — 저장된 이달 이야기 (없으면 만들지 않는다) */
export const GET = handler(async (req) => {
  const { supabase } = await requireUser();
  const sp = new URL(req.url).searchParams;
  const q = Query.safeParse({ board: sp.get("board"), month: sp.get("month"), today: sp.get("today") });
  if (!q.success) return fail("기간 형식이 올바르지 않습니다.");
  const loaded = await load(supabase, q.data.board, q.data.month, q.data.today);
  if (!loaded) return fail("판을 찾을 수 없습니다.", 404);
  const { review, sum, sig } = loaded;
  if (review?.story) return json<DreamStoryResponse>({ status: "ok", review, stale: review.story_sig !== sig });
  if (sum.activeDays < STORY_MIN_DAYS) return json<DreamStoryResponse>({ status: "few", min: STORY_MIN_DAYS, count: sum.activeDays });
  if (!hasOpenAI()) return json<DreamStoryResponse>({ status: "no_ai" });
  return json<DreamStoryResponse>({ status: "none" });
});

/** POST /api/dream/story { board_id, month, today } — 이달 이야기를 (다시) 쓴다 */
export const POST = handler(async (req) => {
  const { supabase, user } = await requireUser();
  const body = await req.json().catch(() => ({}));
  const q = Query.safeParse({ board: body?.board_id, month: body?.month, today: body?.today });
  if (!q.success) return fail("기간 형식이 올바르지 않습니다.");
  if (!hasOpenAI()) return json<DreamStoryResponse>({ status: "no_ai" });

  const loaded = await load(supabase, q.data.board, q.data.month, q.data.today);
  if (!loaded) return fail("판을 찾을 수 없습니다.", 404);
  const { sum, input, quotes, sig } = loaded;
  if (sum.activeDays < STORY_MIN_DAYS) return json<DreamStoryResponse>({ status: "few", min: STORY_MIN_DAYS, count: sum.activeDays });

  const { story, model } = await generateDreamStory(input, quotes);
  const { data: review, error } = await supabase
    .from("dream_reviews")
    .upsert(
      { user_id: user.id, board_id: q.data.board, period: "month", period_start: q.data.month, story, story_model: model, story_sig: sig },
      { onConflict: "user_id,board_id,period,period_start" },
    )
    .select("*")
    .single<DreamReviewRow>();
  if (error || !review) return fail(error?.message ?? "이야기 저장 실패", 500);
  return json<DreamStoryResponse>({ status: "ok", review, stale: false });
});
