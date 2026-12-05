import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  DreamBoardRow,
  DreamCategoryRow,
  DreamCellFactorRow,
  DreamCellRow,
  DreamData,
  DreamLogRow,
  DreamReviewRow,
} from "@/lib/types";

/** numeric 칼럼은 문자열로 올 수도 있어 숫자로 맞춘다 */
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function normCell(c: DreamCellRow): DreamCellRow {
  return { ...c, start_value: num(c.start_value), target_value: num(c.target_value) };
}
export function normLog(l: DreamLogRow): DreamLogRow {
  return { ...l, value: num(l.value) };
}

/** 쓰는 판(없으면 board 가 null)과 그 판의 모든 것. boardId 를 주면 그 판 (보관한 판 보기) */
export async function loadDream(supabase: SupabaseClient, boardId?: string): Promise<DreamData> {
  const { data: boards, error } = await supabase
    .from("dream_boards")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  const all = (boards ?? []) as DreamBoardRow[];
  const board = (boardId ? all.find((b) => b.id === boardId) : all.find((b) => !b.archived_at)) ?? null;
  const archivedBoards = all.filter((b) => b.archived_at);
  if (!board) {
    return { board: null, archivedBoards, categories: [], cells: [], logs: [], reviews: [], cellFactors: [] };
  }
  const { data: cats, error: catErr } = await supabase
    .from("dream_categories")
    .select("*")
    .eq("board_id", board.id)
    .order("position");
  if (catErr) throw catErr;
  const categories = (cats ?? []) as DreamCategoryRow[];
  const catIds = categories.map((c) => c.id);
  const { data: cellRows, error: cellErr } = catIds.length
    ? await supabase.from("dream_cells").select("*").in("category_id", catIds).order("position")
    : { data: [], error: null };
  if (cellErr) throw cellErr;
  const cells = ((cellRows ?? []) as DreamCellRow[]).map(normCell);
  const cellIds = cells.map((c) => c.id);
  const [logs, reviews, factors] = await Promise.all([
    cellIds.length
      ? supabase.from("dream_logs").select("*").in("cell_id", cellIds).order("log_date").limit(20000)
      : Promise.resolve({ data: [], error: null }),
    supabase.from("dream_reviews").select("*").eq("board_id", board.id).order("period_start"),
    cellIds.length
      ? supabase.from("dream_cell_factors").select("*").in("cell_id", cellIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (logs.error) throw logs.error;
  if (reviews.error) throw reviews.error;
  if (factors.error) throw factors.error;
  return {
    board,
    archivedBoards,
    categories,
    cells,
    logs: ((logs.data ?? []) as DreamLogRow[]).map(normLog),
    reviews: (reviews.data ?? []) as DreamReviewRow[],
    cellFactors: (factors.data ?? []) as DreamCellFactorRow[],
  };
}

/** 카테고리 하나가 지금 쓰는 판의 것인지 (보관하지 않은 판·카테고리) */
export async function liveCategory(supabase: SupabaseClient, id: string) {
  const { data } = await supabase
    .from("dream_categories")
    .select("*, dream_boards!inner(archived_at)")
    .eq("id", id)
    .is("archived_at", null)
    .is("dream_boards.archived_at", null)
    .maybeSingle();
  return (data as (DreamCategoryRow & { dream_boards: unknown }) | null) ?? null;
}
