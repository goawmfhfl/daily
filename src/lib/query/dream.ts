"use client";

import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { qk } from "./keys";
import { fetchers, yearWindow } from "./hooks";
import type {
  DreamBoardRow,
  DreamCategoryRow,
  DreamCellFactorRow,
  DreamCellKind,
  DreamCellRow,
  DreamData,
  DreamLogRow,
  DreamMeasure,
  DreamReviewRow,
  DreamStoryResponse,
  HabitCheckRow,
  HabitRow,
  PeriodKind,
} from "@/lib/types";

/**
 * 꿈 만다라트 쿼리·변경. 판 전체를 qk.dream 하나로 받아 두고, 고칠 때마다 그 캐시를 바로 바꾼다.
 * 반복 칸의 체크는 지속활동 체크(useToggleHabitCheck)를 그대로 쓴다.
 */

export function useDream() {
  return useQuery({ queryKey: qk.dream, queryFn: fetchers.dream });
}

/** 보관한 옛 판 (읽기만) */
export function useDreamBoard(id: string | null) {
  return useQuery({
    queryKey: qk.dreamBoard(id ?? ""),
    queryFn: () => api<DreamData>(`/api/dream?board=${id}`),
    enabled: !!id,
  });
}

/** 지속활동 체크 1년치 */
export function useYearChecks(today: string | null) {
  const w = today ? yearWindow(today) : null;
  return useQuery({
    queryKey: qk.habitChecks(w?.from ?? "", w?.to ?? ""),
    queryFn: () => fetchers.habitChecks(w!.from, w!.to),
    enabled: !!w,
  });
}

/* ───────── 캐시 도우미 ───────── */

function patchDream(qc: QueryClient, fn: (d: DreamData) => DreamData) {
  qc.setQueryData<DreamData>(qk.dream, (d) => (d ? fn(d) : d));
}

const upsert = <T extends { id: string }>(list: T[], row: T) =>
  list.some((x) => x.id === row.id) ? list.map((x) => (x.id === row.id ? row : x)) : [...list, row];

function upsertHabit(qc: QueryClient, habit: HabitRow | null | undefined) {
  if (!habit) return;
  qc.setQueryData<HabitRow[]>(qk.habits, (list) => (list ? upsert(list, habit) : list));
}

/* ───────── 판 ───────── */

export interface NewBoardInput {
  dream: string;
  categories?: { position: number; name: string; emoji?: string | null; color?: string | null }[];
  habits?: { habit_id: string; position: number }[];
  renew?: boolean;
}

export function useCreateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NewBoardInput) => api<DreamData>("/api/dream/boards", { method: "POST", body }),
    onSuccess: (data) => {
      qc.setQueryData(qk.dream, data);
      void qc.invalidateQueries({ queryKey: ["dream-story"], refetchType: "none" });
    },
  });
}

export function useUpdateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; dream?: string; note?: string | null }) =>
      api<{ board: DreamBoardRow }>(`/api/dream/boards/${id}`, { method: "PATCH", body }),
    onMutate: ({ id, ...patch }) => {
      const prev = qc.getQueryData<DreamData>(qk.dream);
      patchDream(qc, (d) => (d.board?.id === id ? { ...d, board: { ...d.board, ...patch } } : d));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.dream, ctx.prev),
    onSuccess: ({ board }) => patchDream(qc, (d) => ({ ...d, board })),
  });
}

/* ───────── 카테고리 ───────── */

export interface CategoryInput {
  name: string;
  emoji?: string | null;
  color?: string | null;
  vision?: string | null;
}

export function useSaveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ({ id: string } | { board_id: string; position: number }) & Partial<CategoryInput>) =>
      "id" in v
        ? api<{ category: DreamCategoryRow }>(`/api/dream/categories/${v.id}`, {
            method: "PATCH",
            body: { ...v, id: undefined },
          })
        : api<{ category: DreamCategoryRow }>("/api/dream/categories", { method: "POST", body: v }),
    onSuccess: ({ category }) => patchDream(qc, (d) => ({ ...d, categories: upsert(d.categories, category) })),
  });
}

export function useArchiveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ ok: true; archived_at: string }>(`/api/dream/categories/${id}`, { method: "DELETE" }),
    onSuccess: ({ archived_at }, id) =>
      patchDream(qc, (d) => ({
        ...d,
        categories: d.categories.map((c) => (c.id === id ? { ...c, archived_at } : c)),
        cells: d.cells.map((c) => (c.category_id === id && !c.archived_at ? { ...c, archived_at } : c)),
      })),
  });
}

/** 보관한 카테고리 되살리기 (함께 보관했던 칸도) */
export function useRestoreCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<{ category: DreamCategoryRow; cells: DreamCellRow[]; unlinked: number }>(`/api/dream/categories/${id}/restore`, { method: "POST" }),
    onSuccess: ({ category, cells }) =>
      patchDream(qc, (d) => ({ ...d, categories: upsert(d.categories, category), cells: cells.reduce((l, c) => upsert(l, c), d.cells) })),
  });
}

/** 보관한 칸 되살리기 */
export function useRestoreCell() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ cell: DreamCellRow; unlinked: boolean }>(`/api/dream/cells/${id}/restore`, { method: "POST" }),
    onSuccess: ({ cell }) => patchDream(qc, (d) => ({ ...d, cells: upsert(d.cells, cell) })),
  });
}

/* ───────── 칸 ───────── */

export type HabitLinkInput =
  | { mode: "new"; weekdays: number[]; emoji?: string | null }
  | { mode: "link"; habit_id: string }
  | { mode: "unlink" };

export interface CellInput {
  title: string;
  kind: DreamCellKind;
  note?: string | null;
  due_on?: string | null;
  done_on?: string | null;
  unit?: string | null;
  start_value?: number | null;
  target_value?: number | null;
  measure?: DreamMeasure | null;
  habit?: HabitLinkInput;
}

type SaveCellVars =
  | ({ id: string } & Partial<CellInput>)
  | ({ category_id: string; position: number } & CellInput);

export function useSaveCell() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: SaveCellVars) =>
      "id" in v
        ? api<{ cell: DreamCellRow; habit: HabitRow | null }>(`/api/dream/cells/${v.id}`, {
            method: "PATCH",
            body: { ...v, id: undefined },
          })
        : api<{ cell: DreamCellRow; habit: HabitRow | null }>("/api/dream/cells", { method: "POST", body: v }),
    onSuccess: ({ cell, habit }) => {
      patchDream(qc, (d) => ({ ...d, cells: upsert(d.cells, cell) }));
      upsertHabit(qc, habit);
    },
  });
}

/** 한 번 칸 끝냄 / 되돌리기: 누르는 즉시 */
export function useToggleTaskDone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, done_on }: { id: string; done_on: string | null }) =>
      api<{ cell: DreamCellRow }>(`/api/dream/cells/${id}`, { method: "PATCH", body: { done_on } }),
    onMutate: ({ id, done_on }) => {
      const prev = qc.getQueryData<DreamData>(qk.dream);
      patchDream(qc, (d) => ({ ...d, cells: d.cells.map((c) => (c.id === id ? { ...c, done_on } : c)) }));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.dream, ctx.prev),
    onSuccess: ({ cell }) => patchDream(qc, (d) => ({ ...d, cells: upsert(d.cells, cell) })),
  });
}

export function useArchiveCell() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, deleteHabit }: { id: string; deleteHabit: boolean }) =>
      api<{ ok: true; archived_at: string; habit_deleted: string | null }>(
        `/api/dream/cells/${id}${deleteHabit ? "?habit=delete" : ""}`,
        { method: "DELETE" },
      ),
    onSuccess: ({ archived_at, habit_deleted }, { id }) => {
      patchDream(qc, (d) => ({
        ...d,
        cells: d.cells.map((c) =>
          c.id === id ? { ...c, archived_at } : habit_deleted && c.habit_id === habit_deleted ? { ...c, habit_id: null } : c,
        ),
      }));
      if (habit_deleted) {
        qc.setQueryData<HabitRow[]>(qk.habits, (list) => list?.filter((h) => h.id !== habit_deleted));
        qc.setQueriesData<HabitCheckRow[]>({ queryKey: ["habit-checks"] }, (list) =>
          list?.filter((c) => c.habit_id !== habit_deleted),
        );
      }
    },
  });
}

export type SlotMove = { id: string; position: number; category_id?: string };

/** 칸 삭제 (되돌릴 수 없음): 값·메모·감정 연결도 함께. deleteHabit 이면 이어진 지속활동까지 */
export function useDeleteCell() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, deleteHabit }: { id: string; deleteHabit: boolean }) =>
      api<{ ok: true; habit_deleted: string | null }>(`/api/dream/cells/${id}?permanent=1${deleteHabit ? "&habit=delete" : ""}`, {
        method: "DELETE",
      }),
    onSuccess: ({ habit_deleted }, { id }) => {
      patchDream(qc, (d) => ({
        ...d,
        cells: d.cells.filter((c) => c.id !== id),
        logs: d.logs.filter((l) => l.cell_id !== id),
        cellFactors: d.cellFactors.filter((f) => f.cell_id !== id),
      }));
      if (habit_deleted) {
        qc.setQueryData<HabitRow[]>(qk.habits, (list) => list?.filter((h) => h.id !== habit_deleted));
        qc.setQueriesData<HabitCheckRow[]>({ queryKey: ["habit-checks"] }, (list) => list?.filter((c) => c.habit_id !== habit_deleted));
      }
    },
  });
}

/** 카테고리 삭제 (되돌릴 수 없음): 그 안의 칸·값·메모도 함께. 이어진 지속활동은 남는다 */
export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<{ ok: true }>(`/api/dream/categories/${id}?permanent=1`, { method: "DELETE" }),
    onSuccess: (_r, id) =>
      patchDream(qc, (d) => {
        const gone = new Set(d.cells.filter((c) => c.category_id === id).map((c) => c.id));
        return {
          ...d,
          categories: d.categories.filter((c) => c.id !== id),
          cells: d.cells.filter((c) => !gone.has(c.id)),
          logs: d.logs.filter((l) => !gone.has(l.cell_id)),
          cellFactors: d.cellFactors.filter((f) => !gone.has(f.cell_id)),
        };
      }),
  });
}

/** 자리 맞바꾸기 (끌어 놓기): 화면 먼저, 실패하면 되돌림. 칸에 category_id 를 주면 다른 카테고리로 옮긴다 */
export function useMoveSlots() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, moves }: { kind: "category" | "cell"; moves: SlotMove[] }) => {
      const cross = kind === "cell" && moves.some((m) => m.category_id);
      return api("/api/dream/order", {
        method: "PUT",
        body: {
          kind,
          ids: moves.map((m) => m.id),
          positions: moves.map((m) => m.position),
          ...(cross ? { categories: moves.map((m) => m.category_id) } : {}),
        },
      });
    },
    onMutate: ({ kind, moves }) => {
      const prev = qc.getQueryData<DreamData>(qk.dream);
      const by = new Map(moves.map((m) => [m.id, m]));
      patchDream(qc, (d) =>
        kind === "category"
          ? { ...d, categories: d.categories.map((c) => (by.has(c.id) ? { ...c, position: by.get(c.id)!.position } : c)) }
          : {
              ...d,
              cells: d.cells.map((c) => {
                const m = by.get(c.id);
                return m ? { ...c, position: m.position, category_id: m.category_id ?? c.category_id } : c;
              }),
            },
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.dream, ctx.prev),
  });
}

/* ───────── 칸 기록 (숫자 값 · 메모) ───────── */

export function useAddLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { cell_id: string; log_date: string; value?: number | null; note?: string | null }) =>
      api<{ log: DreamLogRow }>("/api/dream/logs", { method: "POST", body }),
    onSuccess: ({ log }) => patchDream(qc, (d) => ({ ...d, logs: [...d.logs, log] })),
  });
}

export function useDeleteLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api(`/api/dream/logs/${id}`, { method: "DELETE" }),
    onMutate: (id) => {
      const prev = qc.getQueryData<DreamData>(qk.dream);
      patchDream(qc, (d) => ({ ...d, logs: d.logs.filter((l) => l.id !== id) }));
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(qk.dream, ctx.prev),
  });
}

/* ───────── 돌아보기 ───────── */

export interface ReviewInput {
  board_id: string;
  period: PeriodKind;
  period_start: string;
  focus_cell_ids?: string[];
  scores?: Record<string, number | null>;
  notes?: Record<string, string>;
  note?: string | null;
}

export function useSaveReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReviewInput) => api<{ review: DreamReviewRow }>("/api/dream/reviews", { method: "PUT", body }),
    onSuccess: ({ review }) => {
      patchDream(qc, (d) => ({ ...d, reviews: upsert(d.reviews, review) }));
      // 점수·한 줄이 바뀌면 이달 이야기의 "새로 반영" 여부를 다시 확인
      if (review.period === "month") {
        void qc.invalidateQueries({ queryKey: qk.dreamStory(review.board_id, review.period_start), refetchType: "none" });
      }
    },
  });
}

/* ───────── 감정 요인 잇기 ───────── */

export function useSetCellFactors() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, entity_ids }: { id: string; entity_ids: string[] }) =>
      api<{ links: DreamCellFactorRow[] }>(`/api/dream/cells/${id}/factors`, { method: "PUT", body: { entity_ids } }),
    onSuccess: ({ links }, { id }) =>
      patchDream(qc, (d) => ({ ...d, cellFactors: [...d.cellFactors.filter((f) => f.cell_id !== id), ...links] })),
  });
}

/* ───────── 이달 이야기 (AI) ───────── */

export function useDreamStory(boardId: string | null, month: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.dreamStory(boardId ?? "", month),
    queryFn: () => api<DreamStoryResponse>(`/api/dream/story?board=${boardId}&month=${month}&today=${todayParam()}`),
    enabled: enabled && !!boardId,
    refetchOnWindowFocus: false,
  });
}

export function useGenerateDreamStory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { board_id: string; month: string }) =>
      api<DreamStoryResponse>("/api/dream/story", { method: "POST", body: { ...v, today: todayParam() } }),
    onSuccess: (res, v) => {
      qc.setQueryData(qk.dreamStory(v.board_id, v.month), res);
      if (res.status === "ok") patchDream(qc, (d) => ({ ...d, reviews: upsert(d.reviews, res.review) }));
    },
  });
}

/** 기기 기준 오늘 (서버는 UTC 라 진행 중인 달의 "오늘"을 기기에서 알려 준다) */
function todayParam() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
